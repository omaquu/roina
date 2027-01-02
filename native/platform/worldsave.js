// No integers are converted to JSON numbers. Blood validates the complete
// packet before adopting any part of it. Zero means no existing slot.
Object.assign(host.imports, {
  roina_world_slot(ptr, capacity) {
    const selected = options.getAll("slot");
    if (!selected.length) return -1;
    if (selected.length !== 1 || selected[0].length > capacity) return -2;
    const bytes = new TextEncoder().encode(selected[0]);
    if (bytes.length > capacity) return -2;
    new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
    return bytes.length;
  },
  roina_world_read(key, len, ptr, capacity) {
    try {
      const buf = wasm.memory.buffer;
      const name = new TextDecoder().decode(new Uint8Array(buf, key, len));
      const data = localStorage.getItem(name);
      if (data === null) return 0;
      if (!data || data.length > 4 * Math.ceil(capacity / 3)) return -1;
      const raw = atob(data);
      if (!raw.length || raw.length > capacity || btoa(raw) !== data) return -1;
      const bytes = new Uint8Array(buf, ptr, raw.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
      return bytes.length;
    } catch {
      return -1;
    }
  },
  roina_world_write(key, len, ptr, n) {
    try {
      const buf = wasm.memory.buffer;
      const name = new TextDecoder().decode(new Uint8Array(buf, key, len));
      const bytes = new Uint8Array(buf, ptr, n);
      let raw = "";
      for (let i = 0; i < n; i += 4096)
        raw += String.fromCharCode(...bytes.subarray(i, i + 4096));
      localStorage.setItem(name, btoa(raw));
      return 1;
    } catch {
      return -1;
    }
  },
});
