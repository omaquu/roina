// Experimental GPU parity probe: one u32 per voxel instead of the CPU byte format.
@group(0) @binding(0) var<storage, read> field: array<u32>;
@group(0) @binding(1) var<storage, read_write> masks: array<u32>;

@compute @workgroup_size(64)
fn faces(@builtin(global_invocation_id) id: vec3u) {
    let i = id.x;
    if i >= arrayLength(&field) { return; }
    let x = i % 14u;
    let z = (i / 14u) % 14u;
    let y = i / 196u;
    masks[i] = 0u;
    if x == 0u || x == 13u || z == 0u || z == 13u || y == 0u || y == 55u || field[i] == 0u { return; }
    masks[i] = select(0u, 1u, field[i-1u] == 0u)
             | select(0u, 2u, field[i+1u] == 0u)
             | select(0u, 4u, field[i-196u] == 0u)
             | select(0u, 8u, field[i+196u] == 0u)
             | select(0u, 16u, field[i-14u] == 0u)
             | select(0u, 32u, field[i+14u] == 0u);
}
