// Embedded sibling packs. No callback captures an address in WASM memory.
// Cancellation discards the old reader even if ticket numbers are reused.
let treeRead;

function treeCancel() {
  treeRead?.reader?.abort();
  treeRead = null;
}

function treeClose() {
  treeCancel();
}

const treeImports = {
  roina_tree_cancel: treeCancel,
  roina_tree_submit(ticket, offset, count, replay) {
    if (
      lost ||
      treeRead ||
      ticket < 1 ||
      offset < 0 ||
      count < 1 ||
      count > 4096 * 126 ||
      offset > 2 * 16384 * 126 - count
    )
      return 0;
    try {
      // Each quartet represents three source bytes. Include at most two
      // neighbours on each side so the encoded HTML stays the only full copy.
      const last = 4 * Math.ceil((offset + count) / 3);
      if (last > treeEncoded.length) return 0;
      const encoded = treeEncoded.slice(4 * Math.floor(offset / 3), last);
      const decoded = Uint8Array.fromBase64
        ? Uint8Array.fromBase64(encoded)
        : Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0));
      const bytes = decoded.subarray(offset % 3, (offset % 3) + count);
      if (bytes.length !== count) return 0;
      if (replay || typeof FileReader === "undefined") {
        treeRead = { ticket, count, bytes };
      } else {
        const reader = new FileReader();
        reader.readAsArrayBuffer(new Blob([bytes]));
        treeRead = { ticket, count, reader };
      }
      return 1;
    } catch {
      return 0;
    }
  },
  roina_tree_poll(ticket, ptr, n) {
    const job = treeRead;
    if (lost || !job || job.ticket !== ticket || job.count !== n) return -1;
    if (job.reader && job.reader.readyState !== FileReader.DONE) return 0;
    treeRead = null;
    const bytes = job.bytes ?? new Uint8Array(job.reader.result);
    if (bytes.length !== n || (ptr >>> 0) + n > memory.buffer.byteLength)
      return -1;
    new Uint8Array(memory.buffer, ptr >>> 0, n).set(bytes);
    return 1;
  },
  // Copy slot boundaries once. Retaining WASM views across calls would be
  // unsafe if the arena grows before the next request.
  roina_tree_bank(first, roots, ptr, n, limits, words) {
    if (
      first < 0 ||
      roots < 1 ||
      roots > 8 ||
      words < 2 ||
      words > 14 ||
      words % 2 ||
      first + roots + 4 * (words / 2 - 1) > 256 ||
      limits & 3 ||
      (limits >>> 0) + words * 4 > memory.buffer.byteLength
    )
      return 0;
    const table = new Int32Array(memory.buffer, limits >>> 0, words).slice();
    if (table[1] < 1 || table[1] > 49152 || n !== 10 * table[1]) return 0;
    for (let i = 0; i < words; i += 2) {
      if (
        table[i] <= 0 ||
        table[i] > 3 * 49152 ||
        table[i] % 3 ||
        table[i + 1] > 65535 ||
        (i && (table[i] <= table[i - 2] || table[i + 1] < table[i - 1]))
      )
        return 0;
    }
    if (!imports.roina_vertex_bank(ptr, n, table[words - 2], table[words - 1]))
      return 0;
    vertexBank.tree = { first: first + roots, table };
    return 1;
  },
  roina_tree_page(slot, lengths, words, ptr, n, attributes, floats) {
    const bank = vertexBank;
    const table = bank?.tree?.table;
    if (
      lost ||
      !gl ||
      !table ||
      bank.used !== table[0] ||
      slot < 0 ||
      slot >= table.length / 2 - 1 ||
      words !== 4 ||
      n <= 0 ||
      n > 12288 ||
      n > table[2 * slot + 2] - table[2 * slot] ||
      floats < 0 ||
      floats % 10 ||
      floats / 10 > table[2 * slot + 3] - table[2 * slot + 1] ||
      lengths & 3 ||
      ptr & 1 ||
      attributes & 3 ||
      (lengths >>> 0) + 16 > memory.buffer.byteLength ||
      (ptr >>> 0) + 2 * n > memory.buffer.byteLength ||
      (attributes >>> 0) + 4 * floats > memory.buffer.byteLength
    )
      return 0;
    const first = bank.tree.first + 4 * slot;
    const counts = new Int32Array(memory.buffer, lengths >>> 0, 4);
    let start = table[2 * slot],
      total = 0;
    for (let i = 0; i < 4; i++) {
      if (counts[i] <= 0 || counts[i] % 3 || counts[i] > 3072) return 0;
      total += counts[i];
      const old = meshes.get(first + i);
      if (
        old &&
        (!old.indexed ||
          old.offset < 2 * bank.used ||
          (!i && old.offset !== 2 * start))
      )
        return 0;
    }
    if (total !== n) return 0;
    const vertex = table[2 * slot + 1];
    for (const id of new Uint16Array(memory.buffer, ptr >>> 0, n))
      if (id >= table[1] && (id < vertex || id >= vertex + floats / 10))
        return 0;
    if (floats) {
      const then = stats ? performance.now() : 0;
      const data = new Float32Array(memory.buffer, attributes >>> 0, floats);
      gl.bindBuffer(gl.ARRAY_BUFFER, bank.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, vertex * 40, data);
      if (stats) {
        stats[0] += floats * 4;
        stats[1] += (performance.now() - then) / 1000;
      }
    }
    if (
      (floats && gl.getError() !== gl.NO_ERROR) ||
      !uploadIndices(start, ptr, n)
    ) {
      for (let i = 0; i < 4; i++) meshes.delete(first + i);
      return 0;
    }
    bank.pageBase = bank.used;
    for (let i = 0; i < 4; i++) {
      indexRange(first + i, start, counts[i]);
      start += counts[i];
    }
    return 1;
  },
};
