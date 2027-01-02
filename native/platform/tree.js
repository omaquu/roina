// Embedded sibling packs. No callback captures an address in WASM memory.
// Cancellation discards the old reader even if ticket numbers are reused.
let treePack, treeRead;

function treeCancel() {
  treeRead?.reader?.abort();
  treeRead = null;
}

function treeClose() {
  treeCancel();
  treePack = null;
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
      count > 24576 ||
      offset > 196608 - count
    )
      return 0;
    try {
      treePack ??= Uint8Array.fromBase64
        ? Uint8Array.fromBase64(treeEncoded)
        : Uint8Array.from(atob(treeEncoded), (ch) => ch.charCodeAt(0));
      const bytes = treePack.subarray(offset, offset + count);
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
  roina_tree_page(first, offset, lengths, words, ptr, n) {
    const bank = vertexBank;
    if (
      lost ||
      !gl ||
      !bank ||
      first < 0 ||
      first > 252 ||
      offset < 0 ||
      offset % 3 ||
      words !== 4 ||
      n > 12288 ||
      lengths & 3 ||
      (lengths >>> 0) + 16 > memory.buffer.byteLength
    )
      return 0;
    const counts = new Int32Array(memory.buffer, lengths >>> 0, 4);
    let start = bank.used + offset,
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
    if (total !== n || !uploadIndices(start, ptr, n)) return 0;
    bank.pageBase = bank.used;
    for (let i = 0; i < 4; i++) {
      indexRange(first + i, start, counts[i]);
      start += counts[i];
    }
    return 1;
  },
};
