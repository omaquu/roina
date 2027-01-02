// Origin-local device. Return -1 on denied access, corrupt data or quota
// failure so the Blood client can keep playing without replacing the file.
Object.assign(host.imports, {
  roina_city_read(key, len, ptr, n) {
    try {
      const buf = wasm.memory.buffer;
      const name = new TextDecoder().decode(new Uint8Array(buf, key, len));
      const data = localStorage.getItem(name);
      if (data === null) return 0;
      if (data.length !== 4 * Math.ceil(n / 3)) return -1;
      const raw = atob(data);
      if (raw.length !== n) return -1;
      const bytes = new Uint8Array(buf, ptr, n);
      for (let i = 0; i < n; i++) bytes[i] = raw.charCodeAt(i);
      return 1;
    } catch {
      return -1;
    }
  },
  roina_city_write(key, len, ptr, n) {
    try {
      const buf = wasm.memory.buffer;
      const name = new TextDecoder().decode(new Uint8Array(buf, key, len));
      const bytes = new Uint8Array(buf, ptr, n);
      localStorage.setItem(name, btoa(String.fromCharCode(...bytes)));
      return 1;
    } catch {
      return -1;
    }
  },
});
