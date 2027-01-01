# Quarry with hierarchical depth

Build the [paged OBJ viewer](MESH-PAGES.md) and its paired CPU experiment with the same camera and material.

```sh
./roina build quarry-hiz both
./roina build quarry-hiz-control both
```

Open either HTML file offline in WebGL 2 or run the desktop executable beside its `model.rgeo`. A/D orbits, W/S zooms and C cycles through three modes. The first uses hierarchical depth in `quarry-hiz` and frustum selection in the control. The second keeps the same solid panel and disables depth culling in both. The third removes the panel. The first two modes share a HUD so pixel comparisons can include every pixel.

Opt into [GPU depth and indirect drawing](GPU-HIZ.md) with `?webgpu` or `ROINA_GPU=1`. The control stays frustum-only. The regular `quarry` build retains its original analytic CPU and GPU occlusion paths.

## What the CPU tests

1. The [partitioner](../native/modules/meshasset/cook/partition.blood) records the minimum and maximum position of each cluster's actual triangle corners. The [cooker](../native/modules/meshasset/cook/pack.blood) appends six f64 constants per cluster to its generated Blood source. The coarser cut collapses edges to existing vertices of that cluster. A build test checks both index streams against each local and transformed box.
2. The [page selector](../native/modules/meshpages/pages.blood) performs the same sphere frustum tests, detail requests, replacements and LOD selection before either visibility policy. A hidden cluster can still occupy a page. An absent detail page draws the permanent coarse cut if the cluster is visible.
3. The [visibility pass](../native/modules/meshpages/hiz/active.blood) takes the front face of the solid shutter, excluding decoration. It intersects the declared rectangle with its actual f32 end coordinates and rejects clipped or backwards covers as depth sources. Windows smaller than 48 pixels on either axis bypass the pass. Every applicable frame rebuilds a 161 × 91 hierarchy from the current view-projection matrix.
4. For each visible sphere, transform the local box into a conservative world box. Sum the smaller and larger endpoint products per axis, allowing shear and reflection. Expand each axis by a rounding margin proportional to the absolute terms before cancellation. Omit a draw only when the entire projected box passes the depth test.

The `hiz` profile row reports frustum candidates, culled clusters, triangles saved at the selected LOD, depth bytes and CPU build and query microseconds. The full pyramid uses 78,660 depth bytes. This excludes projection data, the generated boxes, resident pages and graphics driver storage. Bypassed passes report zero bytes and zero time. The `pages` row records the resulting cut in source order. The `hiz` timings exclude asynchronous GPU completion.
