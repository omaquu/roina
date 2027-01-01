// Isolated Playwright page hook shared by the two mesh conformance tests.
export function inspect() {
  let device, args, output, source, readback;
  const create = GPUDevice.prototype.createBuffer;
  const finish = GPUCommandEncoder.prototype.finish;
  const destroy = GPUDevice.prototype.destroy;
  let frames = 0,
    draws = 0,
    dispatches = 0,
    released = false;
  const draw = GPURenderPassEncoder.prototype.drawIndexedIndirect;
  GPURenderPassEncoder.prototype.drawIndexedIndirect = function (
    buffer,
    offset,
  ) {
    if (buffer !== args || offset !== 0)
      throw Error("Unexpected indirect command");
    draws++;
    return draw.apply(this, arguments);
  };
  const dispatch = GPUComputePassEncoder.prototype.dispatchWorkgroups;
  GPUComputePassEncoder.prototype.dispatchWorkgroups = function () {
    dispatches++;
    return dispatch.apply(this, arguments);
  };
  GPUDevice.prototype.createBuffer = function (desc) {
    if (
      !["indices", "cluster arguments", "visible indices"].includes(desc.label)
    )
      return create.call(this, desc);
    device = this;
    const buffer = create.call(this, {
      ...desc,
      usage: desc.usage | GPUBufferUsage.COPY_SRC,
    });
    if (desc.label === "indices") source = buffer;
    if (desc.label === "cluster arguments") args = buffer;
    if (desc.label === "visible indices") output = buffer;
    return buffer;
  };
  GPUCommandEncoder.prototype.finish = function () {
    if (output && frames < 96) {
      const stride = args.size + output.size;
      if (!readback) {
        readback = create.call(device, {
          size: 96 * stride + source.size,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        });
        this.copyBufferToBuffer(source, 0, readback, 96 * stride, source.size);
      }
      this.copyBufferToBuffer(args, 0, readback, frames * stride, args.size);
      this.copyBufferToBuffer(
        output,
        0,
        readback,
        frames * stride + args.size,
        output.size,
      );
      frames++;
    }
    return finish.apply(this, arguments);
  };
  GPUDevice.prototype.destroy = function () {
    if (this === device) released = true;
    else destroy.call(this);
  };
  window.matches = async (rows) => {
    await readback.mapAsync(GPUMapMode.READ);
    const words = new Uint32Array(readback.getMappedRange());
    const stride = (args.size + output.size) / 4;
    if (rows[0].indices) {
      // Paged meshes overwrite source slots between draws. Compare the
      // output of every WebGPU gather with independently checked GL data.
      for (const [i, row] of rows.entries()) {
        const at = i * stride;
        const want = row.args.concat(row.ends);
        if (want.some((v, j) => words[at + j] !== v))
          throw Error("Wrong paged command or cluster cut at frame " + i);
        const first = at + args.size / 4;
        if (row.indices.some((v, j) => words[first + j] !== v))
          throw Error("Wrong paged index at frame " + i);
      }
      readback.unmap();
      destroy.call(device);
      return { frames, draws, dispatches, released };
    }
    const full = words.subarray(96 * stride);
    const all = rows.findIndex((r) => r.all);
    const ends = words.slice(all * stride + 5, all * stride + 53);
    let offset = 0;
    for (const end of ends) {
      if (end <= offset || end - offset > 48 || end % 3)
        throw Error("Invalid cluster range");
      offset = end;
    }
    if (offset !== full.length || offset !== 764 * 3)
      throw Error("Incomplete index bank");
    for (const [i, row] of rows.entries()) {
      const at = i * stride;
      if (
        words[at] !== row.triangles * 3 ||
        words[at + 1] !== 1 ||
        words.slice(at + 2, at + 5).some(Boolean)
      )
        throw Error(
          "Incorrect draw arguments at frame " +
            i +
            " got " +
            words[at] +
            " expected " +
            row.triangles * 3,
        );
      let count = 0;
      for (let j = 0; j < 48; j++) {
        if (row.ids.includes(j + 8)) {
          for (let k = j === 0 ? 0 : ends[j - 1]; k < ends[j]; k++) {
            if (words[at + args.size / 4 + count] !== full[k])
              throw Error("Wrong compacted index at frame " + i);
            count++;
          }
        }
        if (words[at + 5 + j] !== count)
          throw Error("Wrong GPU selection at frame " + i);
      }
      if (count !== words[at]) throw Error("Incomplete draw");
    }
    readback.unmap();
    destroy.call(device);
    return { frames, draws, dispatches, released };
  };
}
