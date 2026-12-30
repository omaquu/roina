import { makeFaces } from "../../../engine/voxel/kernel.js";
import bytes from "../../../engine/voxel/faces.wasm?url&inline";
import { meshPacket } from "./packet.js";
// Vite embeds the module as a data URI. No fetch, shared memory or cross-origin isolation.
let faces;
self.onmessage = async ({
  data: {
    id,
    payload: { a, b, edits, kernel },
  },
}) => {
  try {
    if (kernel === "Blood" && !faces) {
      const raw = bytes.startsWith("data:")
        ? Uint8Array.from(atob(bytes.split(",")[1]), (c) => c.charCodeAt(0))
        : await (await fetch(bytes)).arrayBuffer();
      faces = makeFaces(await WebAssembly.compile(raw));
    }
    const packet = meshPacket(
      { edits },
      a,
      b,
      kernel === "Blood" ? faces : undefined,
    );
    self.postMessage(
      { id, packet },
      Object.values(packet).map((v) => v.buffer),
    );
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
