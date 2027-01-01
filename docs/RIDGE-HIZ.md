# Ridge Pass with hierarchical depth

Build `./roina build atlas-ridge-hiz both` and compare against `atlas-ridge-control`. Both use the same camera, residency decisions, texture feedback and draw order. The high and map cameras keep the entire frustum selection. The original `atlas-ridge` and `atlas-ridge-full` builds retain their [analytic classifiers](ATLAS.md#ridge-pass).

## Deriving coverage from rendered terrain

The low camera travels along X = 3 m at a height of 1.9 m. The [Blood pass](../native/samples/atlas/views/hiz.blood) uses the current resident cut and the [grid cooker](../tools/atlas-grid.blood) to find solid silhouettes. These panels are conservative depth bounds for the drawn mountain surface. There is no extra wall in the scene.

1. Mark each selected 8, 16 or 32 m patch on an 8 m grid. Accept a row as a potential occluder only when the entire band from X = 0 to 16 m is present. Every row between the eye and the panel must be complete. Discarding a partial row can only reduce culling.
2. Test far sections at X = 8, 10, 12, 14 and 16 m. A panel spans two adjoining 2 m strips with margins on both sides. Its top sits below the lower height bound of both strips. The bounds cover all three terrain detail levels. No triangle in a level crosses a section except through its vertices or along a shared edge.
3. For each panel, bound all ray intersections with X = 4 m. Let `U` be the upper terrain height over the intersected strips there. The bottom of the far panel is at least `1.9 + (U + 0.05 - 1.9) * (X - 3)`. Consequently every ray through that panel passes above the terrain at X = 4 m and below it at the far section. The 1 m minimum distance to the first section exceeds the near-plane corner distance for the accepted camera range. The continuous, seam-matched surface must cross the ray between these sections.
4. Submit the far panels to the depth pyramid. Fully covered tiles store a conservative maximum depth. Keep every supporting patch and query only boxes whose minimum X is at least 16 m. A stricter depth comparison protects coplanar cases. The filtered list goes to both the colour and texture feedback passes.

Every presentation rebuilds from the current camera and cut. No masks survive a teleport, revision change or missing page. The occlusion trace records the 4,160-byte section table. The `hiz` row reports depth storage separately in `bytes`, CPU construction and query times in microseconds, the frustum candidate count, culled patches and saved triangles. The row reports zero depth bytes when the pass was bypassed. Driver overhead and GPU completion time are outside the two CPU measurements.
