// Tiny, build-pinned kernels only. Compile lazily when a consumer starts;
// share the immutable module, never the mutable instance or its memory.
export function embeddedModule(uri) {
  let compiled;
  return () => {
    if (compiled) return compiled;
    const comma = uri.indexOf(",");
    if (!/^data:[^,]*;base64$/i.test(uri.slice(0, comma)) || comma < 0)
      throw Error("Expected an embedded Blood kernel");
    const bytes = Uint8Array.from(atob(uri.slice(comma + 1)), (c) =>
      c.charCodeAt(0),
    );
    compiled = new WebAssembly.Module(bytes);
    return compiled;
  };
}
