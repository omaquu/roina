# Static models in Blood · R-032

Start with the [SDK prerequisites](GAME-SDK.md#first-game). Use a new project name. The model path may contain spaces.

```sh
./roina new gallery --model "my model.obj" --title "Gallery"
./roina test gallery
./roina run gallery
./roina build gallery both
```

On Windows use `./roina.cmd` with the same arguments. Creating the project copies the file once into `native/samples/gallery/model.obj`. Test and build validate the contents. Edit that copy and [viewer.blood](../native/samples/prism/viewer.blood) in your project. Both exports embed the prepared data. Neither needs a file server or the OBJ at runtime.

For a ready-made example run `./roina run prism`. A/D orbits, W/S changes the lens, P pauses, R resets. C cycles **CULL** (test each cluster against the camera), **ALL** (same view with everything submitted) and **HIGH** (elevated camera). Zoom in to see savings in the profiler. The HUD shows the total number of clusters.

For native builds set ROINA_GPU=1 before launching to request [OpenGL 4.3 compute](WEBGPU.md). The default uses CPU selection and OpenGL 3.3. In the HTML export press Esc and choose [Try WebGPU](WEBGPU.md) to move cluster culling and index compaction onto the GPU. Use WebGL 2 for the default reference.

## Asset contract

The [Prism manifest](../native/samples/prism/game.json) selects API 2, pbr, hud and meshasset. The model field is a filename in the project directory with an ASCII letter, digit, underscore or hyphen stem and an .obj extension. No links. The optional cluster_triangles field accepts integers 1–256 and defaults to 128. Prism uses 16 to exercise visibility on a small object. Increase it if the model would exceed 128 clusters.

| OBJ record | Accepted input |
|---|---|
| v | XYZ metres, Y up, within ±100,000 per axis. Optionally add linear RGB in [0,1]. Default white. |
| vn | XYZ, nonzero. Normalized on import. Without normals each face gets a flat normal. |
| vt | One to three finite components. References are checked. The current shader does not sample a texture. |
| f | Triangles and convex planar quads. Consistent v, v/vt, v//vn or v/vt/vn per face. Positive one-based and negative relative indices refer to earlier records. |
| usemtl | slot0 through slot5, default slot0. Rename materials before export or omit them. Edit gallery_light for [palette parameters](GAME-SDK.md#pbr-materials). |
| o, g, s, mtllib, comments | Ignored. Material files are never opened. |

Triangulate curved or concave polygons before export. Recenter before export. For float precision, the centre on each axis must be within 4,096 bounding radii of zero. Invalid geometry or unsupported records fail at the byte offset of the line. Limits are 8 MiB, 65,535 records per vertex channel and 16,384 triangles after splitting. Empty or oversized results fail the build.

## Data flow and ownership

1. The SDK builds a temporary native [Blood tool](../native/modules/meshasset/cook/pack.blood) with the pinned compiler. Its entry point supplies the filesystem. [Parsing](../native/modules/meshasset/cook/obj.blood), [partitioning](../native/modules/meshasset/cook/partition.blood) and packing are pure. Each split uses the widest centroid axis. Every triangle belongs to exactly one balanced leaf, with a sphere enclosing its corners.
2. Identical position, normal, colour and material records share an index. The generated module holds little-endian ten-float vertices and 16-bit indices in base64, exclusive triangle ends, local spheres and a whole-model sphere. Both targets share the same data in one build. Source filenames and user strings stay out of generated Blood.
3. In setup call [upload_asset(first)](../native/modules/meshasset/asset.blood) once on the render thread. Abort setup on failure. Reserve asset_clusters() consecutive free IDs from first through at most 254. The device owns one shared indexed bank until shutdown. Do not combine with another bank owner such as Atlas. Regular meshes and the HUD can coexist.
4. After submit, call draw_asset(first, camera, model, all, work.enabled) with the same camera and a column-major affine transform. Use the same first ID for every instance. For PBR use rotation, translation and uniform positive scale. On desktop and WebGL 2 the CPU transforms the bounds, tests the frustum and passes visible IDs to the existing indexed group draw. WebGL 2 falls back to separate draws without WEBGL_multi_draw. The asset trace reports selected IDs, submitted triangles and full reference cost.
5. The entire asset stays resident at full detail. This is separate from [Relay's authored LOD pages](GAME-SDK.md#virtual-mesh-pages). For automatic simplification, streamed indices and opaque occlusion select [Quarry](MESH-PAGES.md) with `--paged`. Neither path imports animations or texture maps. To opt out, omit --model when creating a game or remove the module, both model fields and its calls.

## Reproduce

```sh
python3 tools/test-blood-mesh.py
./roina test prism
./roina build prism both
mkdir -p checks
dist-native/prism/Roina --self-test
dist-native/prism/Roina --benchmark > checks/prism.jsonl
node tools/qa-blood-mesh.mjs
```

Use a GL display for the benchmark and install the repository's Playwright Chromium dependencies. The [offline check](../tools/qa-blood-mesh.mjs) compares all 96 selections and final state. A second page forces the individual draw path and compares three zoomed views with ALL. Only the changing HUD label may differ. These tests establish correctness. Measure frame times separately on the intended device.
