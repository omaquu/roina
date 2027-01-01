# Cooking two levels of detail for an OBJ

The [Blood mesh cooker](../native/modules/meshasset/cook/lod.blood) builds two index lists per spatial cluster from the same vertex buffer. A coarse cluster can be drawn while its full page is unavailable or too small on screen to warrant loading. The full-detail positions, indices, cluster order and enclosing spheres stay unchanged. Neither runtime needs to simplify geometry.

## Authoring

Export a triangulated surface with consistent winding and shared normals on smooth areas. Preserve hard edges by splitting normals. Set `cluster_triangles` in the game manifest to a value from 1 to 256, with at most 128 clusters and 16,384 triangles in one model. Larger clusters can expose more interior vertices for simplification. They also cost more to fetch and cull less precisely.

The original [Quarry reliquary](../native/samples/quarry/quarry.obj) has 1,400 triangles. A limit of 96 gives 15 leaves and 1,162 coarse triangles. All 15 leaves simplify. At a limit of 16 the hard edges of Prism leave all 764 triangles intact. A model with no safe contractions still draws correctly with zero geometric error. Flat shading on each face, very small leaves and dense seams can all prevent reduction.

## Rules and bounds

1. Preserve every position used by multiple clusters or split into separate normal, colour or material records. Keep open borders fixed. Require a single closed, consistently wound fan of 3–32 faces around each removable vertex.
2. Consider directed edges by ascending squared length. Break ties with source and destination IDs. Move a removable vertex onto an existing neighbour, discard the two triangles incident to the contracted edge and update the surviving triangles.
3. Reject extra links, duplicate faces, sharp folds, flipped triangles and nearly collapsed triangles. Freeze the entire affected ring. The same boundary vertices and edges survive on both sides of any mixed-detail seam.
4. Store the longest accepted edge in local space with a small rounding margin. At most one corner per original triangle moves. Every point on that triangle moves by at most that corner's displacement under barycentric interpolation. A discarded face maps to an edge. This gives a conservative geometric bound for the cluster.

The bound says nothing about lighting differences or texture detail. The local topology checks assume a valid input surface and do not test for arbitrary intersections with distant surfaces. The reducer produces one coarse cut and one full cut per cluster. It does not recursively merge adjacent clusters or stream vertices.

## Cooked data

All arrays share zero-based cluster IDs. Both end arrays measure exclusive triangle counts. For an index stream the byte range for cluster `i` runs from six times its previous end (zero for the first cluster) to six times its own end.

| Generated function | Contents |
| --- | --- |
| `vertex_data()` | Shared bank of welded 40-byte vertex records |
| `index_data()`, `cluster_ends()` | Original full-detail triangle indices and offsets |
| `coarse_data()`, `coarse_ends()` | Resident coarse indices and offsets |
| `cluster_errors()` | Per-cluster maximum displacement as `f64` in model units |
| `index_page_data(id)` | One full-detail cluster, or an empty string for invalid IDs |
| `page_checksums()` | FNV-1a 32-bit checksums over the decoded bytes of each full-detail page |

The cooker writes standard Base64 for binary data. Each triangle stores three little-endian `u16` indices. A checksum catches accidental data corruption. The file format provides no authentication.

## Checks

Run `python3 tools/test-blood-mesh.py` from the repository root. The importer suite covers malformed geometry and file boundaries. The LOD cases exercise 49 centre positions in a square, directed exterior edges, mixed ownership, split materials, invalid fans, inversions and a known checksum.
