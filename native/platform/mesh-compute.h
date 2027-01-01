// Device calls for the optional GL 4.3 mesh path. The Blood client supplies
// the shader, records and transforms. The graphics program and frame UBO
// remain the same for regular meshes, the indirect draw and the HUD.
#define MESH_GL(X) \
    X(void, GetIntegerv, (GLenum, GLint *)) \
    X(void, Uniform4fv, (GLint, GLsizei, const GLfloat *)) \
    X(void, DeleteProgram, (GLuint)) \
    X(void, DispatchCompute, (GLuint, GLuint, GLuint)) \
    X(void, MemoryBarrier, (GLbitfield)) \
    X(void, DrawElementsIndirect, (GLenum, GLenum, const void *)) \
    X(void, GetBufferSubData, (GLenum, GLintptr, GLsizeiptr, void *))
MESH_GL(DECLARE)

enum { GPU_CLUSTERS, GPU_ARGS, GPU_SOURCE, GPU_COMPACT, GPU_HIZ, GPU_BINDINGS };
enum { GPU_LEVELS = 9, GPU_DEPTH_WORDS = 19665, GPU_LEAVES = 128, GPU_WORDS = 5 + GPU_LEAVES, GPU_INDICES = 49152, GPU_PAGE = 768, GPU_RESERVE = 8 * GPU_PAGE };
static struct {
    int requested, verify, first;
    GLint render, model, bypass, phase, cover;
    GLuint program, vao, vbo, storage[GPU_BINDINGS], count;
    size_t indices, vertices, base, reserve;
    GLint widths[GPU_LEVELS];
    SDL_RWops *file;
} mesh_gpu;

static SDL_GLContext mesh_context(SDL_Window *window) {
    const char *mode = SDL_getenv("ROINA_GPU");
    if (mode && (!strcmp(mode, "1") || !strcmp(mode, "verify"))) {
        mesh_gpu.verify = !strcmp(mode, "verify");
        // Request 4.3 for this context only. A 3.3-only machine must still
        // open the same game and use the Blood CPU selection path.
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 4);
        SDL_GLContext ctx = SDL_GL_CreateContext(window);
        SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
        if (ctx) {
            mesh_gpu.requested = 1;
            return ctx;
        }
        fprintf(stderr, "GL 4.3 unavailable. Using CPU mesh selection. %s\n", SDL_GetError());
    }
    return SDL_GL_CreateContext(window);
}

static int mesh_reserved(int id) {
    return id >= mesh_gpu.first && (unsigned)(id - mesh_gpu.first) < mesh_gpu.count;
}

static void mesh_gpu_close(void) {
    if (mesh_gpu.program) {
        pDeleteBuffers(GPU_BINDINGS, mesh_gpu.storage);
        if (mesh_gpu.vbo) pDeleteBuffers(1, &mesh_gpu.vbo);
        if (mesh_gpu.vao) pDeleteVertexArrays(1, &mesh_gpu.vao);
        pDeleteProgram(mesh_gpu.program);
    }
    if (mesh_gpu.file) SDL_RWclose(mesh_gpu.file);
    memset(&mesh_gpu, 0, sizeof mesh_gpu);
}

int32_t roina_gpu_enabled(void) {
    return mesh_gpu.program != 0;
}

// Called after the GL pipeline opens and before the vertex bank is chosen.
// 0 keeps the ordinary path, -1 rejects a broken shader or device operation.
int32_t roina_compute(const uint8_t *source, size_t n) {
    if (!host.context || !mesh_gpu.requested) return 0;
    if (mesh_gpu.program) return 1;
    if (host.bank || !source || !n) return -1;
#define LOAD_MESH(result, name, args) \
    p##name = (result (APIENTRY *) args) SDL_GL_GetProcAddress("gl" #name); \
    if (!p##name) { fprintf(stderr, "Missing gl%s. Using CPU mesh selection.\n", #name); return 0; }
    MESH_GL(LOAD_MESH)
#undef LOAD_MESH
    GLint major = 0, minor = 0;
    pGetIntegerv(GL_MAJOR_VERSION, &major);
    pGetIntegerv(GL_MINOR_VERSION, &minor);
    if (major < 4 || (major == 4 && minor < 3)) {
        fprintf(stderr, "GL 4.3 unavailable. Using CPU mesh selection.\n");
        return 0;
    }
    pGetIntegerv(GL_CURRENT_PROGRAM, &mesh_gpu.render);
    GLuint shader = compile(GL_COMPUTE_SHADER, source, n);
    if (!shader) return -1;
    GLuint program = pCreateProgram();
    pAttachShader(program, shader);
    pLinkProgram(program);
    pDeleteShader(shader);
    GLint linked = 0;
    pGetProgramiv(program, GL_LINK_STATUS, &linked);
    if (!linked) {
        char log[4096] = {0};
        pGetProgramInfoLog(program, sizeof log, NULL, log);
        fprintf(stderr, "Compute link: %s\n", log);
        pDeleteProgram(program);
        return -1;
    }
    mesh_gpu.model = pGetUniformLocation(program, "model");
    mesh_gpu.bypass = pGetUniformLocation(program, "bypass");
    mesh_gpu.cover = pGetUniformLocation(program, "cover[0]");
    mesh_gpu.phase = pGetUniformLocation(program, "phase");
    if (!gl_ok("mesh program") || mesh_gpu.model < 0 || mesh_gpu.bypass < 0 ||
        mesh_gpu.phase < 0 || mesh_gpu.cover < 0 || !mesh_gpu.render) {
        fprintf(stderr, "Invalid mesh compute uniforms\n");
        pDeleteProgram(program);
        return -1;
    }
    mesh_gpu.program = program;
    fprintf(stderr, "GL mesh compute active%s\n", mesh_gpu.verify ? " (verification readback)" : "");
    return 1;
}

static void mesh_storage(GLuint binding, size_t words, const uint32_t *data) {
    GLuint buffer = mesh_gpu.storage[binding];
    pBindBuffer(GL_SHADER_STORAGE_BUFFER, buffer);
    pBufferData(GL_SHADER_STORAGE_BUFFER, (GLsizeiptr)(words * sizeof(uint32_t)), data,
                data ? GL_STATIC_DRAW : GL_DYNAMIC_COPY);
    pBindBufferBase(GL_SHADER_STORAGE_BUFFER, binding, buffer);
}

int32_t roina_gpu_bank(int32_t first, const float *vertices, size_t nv,
                       const uint32_t *indices, size_t ni, const uint32_t *records, size_t nr, int32_t reserve) {
    if (reserve && reserve != GPU_RESERVE) return 0;
    if (!mesh_gpu.program || mesh_gpu.vao || !vertices || !indices || !records ||
        nv < 30 || nv % 10 || nv > GPU_INDICES * 10 || ni < 3 || ni % 3 || ni > GPU_INDICES ||
        nr < 8 || nr % 8 || nr > GPU_LEAVES * 8 || first < 0 || first > 255 - (int)(nr / 8))
        return 0;
    // Every possible compacted stream must fit, including ALL mode.
    size_t end = 0;
    for (size_t i = 0; i < nr / 8; ++i) {
        size_t start = records[8*i + 4], length = records[8*i + 5];
        if (host.mesh[first+i].vao || start != end || !length || length % 3 || length > ni - end)
            return 0;
        end += length;
    }
    if (end != ni) return 0;
    for (size_t i = 0; i < ni; ++i) if (indices[i] >= nv / 10) return 0;

    double start = host.profile.active ? roina_now() : 0;
    pGenVertexArrays(1, &mesh_gpu.vao);
    pBindVertexArray(mesh_gpu.vao);
    pGenBuffers(1, &mesh_gpu.vbo);
    pBindBuffer(GL_ARRAY_BUFFER, mesh_gpu.vbo);
    pBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)(nv * sizeof(float)), vertices, GL_STATIC_DRAW);
    bind_attributes();
    pGenBuffers(GPU_BINDINGS, mesh_gpu.storage);
    mesh_storage(GPU_CLUSTERS, nr, records);
    mesh_storage(GPU_HIZ, 1, NULL);  // Unused binding on non-depth clients.
    mesh_storage(GPU_ARGS, GPU_WORDS, NULL);
    mesh_gpu.base = ni;
    mesh_gpu.reserve = (size_t)reserve;
    mesh_gpu.vertices = nv / 10;
    mesh_gpu.indices = reserve ? GPU_INDICES : ni;
    mesh_storage(GPU_SOURCE, ni + reserve, reserve ? NULL : indices);
    if (reserve) pBufferSubData(GL_SHADER_STORAGE_BUFFER, 0, (GLsizeiptr)(ni * 4), indices);
    mesh_storage(GPU_COMPACT, mesh_gpu.indices, NULL);
    pBindBuffer(GL_ELEMENT_ARRAY_BUFFER, mesh_gpu.storage[GPU_COMPACT]);
    if (!gl_ok("mesh upload")) return 0;
    mesh_gpu.first = first;
    mesh_gpu.count = (GLuint)(nr / 8);
    if (host.profile.active) {
        host.profile.bytes += nv * sizeof(float) + (ni + nr) * sizeof(uint32_t);
        host.profile.upload_seconds += roina_now() - start;
    }
    return 1;
}

// Validation only. No driver readback or CPU index copy on the gameplay path.
static int mesh_readback(void) {
    uint32_t args[GPU_WORDS];
    pMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
    pGetBufferSubData(GL_DRAW_INDIRECT_BUFFER, 0, sizeof args, args);
    if (!gl_ok("mesh command readback") || args[0] > mesh_gpu.indices) return 0;
    uint32_t *indices = NULL;
    if (args[0]) {
        size_t bytes = args[0] * sizeof *indices;
        indices = malloc(bytes);
        if (!indices) return 0;
        pGetBufferSubData(GL_ELEMENT_ARRAY_BUFFER, 0, (GLsizeiptr)bytes, indices);
        if (!gl_ok("mesh index readback")) { free(indices); return 0; }
    }
    fprintf(stderr, "{\"type\":\"compute\",\"args\":[%u,%u,%u,%u,%u],\"ends\":[",
            args[0], args[1], args[2], args[3], args[4]);
    for (unsigned i = 0; i < mesh_gpu.count; ++i) fprintf(stderr, "%s%u", i ? "," : "", args[5+i]);
    fputs("],\"indices\":[", stderr);
    for (unsigned i = 0; i < args[0]; ++i) fprintf(stderr, "%s%u", i ? "," : "", indices[i]);
    fputs("]}\n", stderr);
    free(indices);
    return 1;
}

// Exact bounded byte ranges only. The Blood client owns the directory,
// checksum, slot selection, retries and fallback policy.
int32_t roina_page_read(int32_t offset, uint8_t *bytes, size_t n) {
    if (offset < 0 || !bytes || !n || n > GPU_PAGE * 2 || (size_t)offset + n > GPU_INDICES * 2) return 0;
    if (!mesh_gpu.file) {
        char *base = SDL_GetBasePath();
        if (!base) return 0;
        size_t length = strlen(base) + sizeof "model.rgeo";
        char *path = SDL_malloc(length);
        if (path) {
            SDL_snprintf(path, length, "%smodel.rgeo", base);
            mesh_gpu.file = SDL_RWFromFile(path, "rb");
            SDL_free(path);
        }
        SDL_free(base);
    }
    return mesh_gpu.file && SDL_RWseek(mesh_gpu.file, offset, RW_SEEK_SET) == offset &&
           SDL_RWread(mesh_gpu.file, bytes, 1, n) == n;
}

static int mesh_update(int binding, size_t at, const uint32_t *data, size_t n) {
    double start = host.profile.active ? roina_now() : 0;
    pBindBuffer(GL_SHADER_STORAGE_BUFFER, mesh_gpu.storage[binding]);
    pBufferSubData(GL_SHADER_STORAGE_BUFFER, (GLintptr)(at * 4), (GLsizeiptr)(n * 4), data);
    if (host.profile.active) {
        host.profile.bytes += n * sizeof(uint32_t);
        host.profile.upload_seconds += roina_now() - start;
    }
    return gl_ok("page upload");
}

int32_t roina_detail_records(const uint32_t *data, size_t n) {
    if (!mesh_gpu.reserve || !data || n != 8 * mesh_gpu.count) return 0;
    size_t total = 0, capacity = mesh_gpu.base + mesh_gpu.reserve;
    for (size_t i = 0; i < n; i += 8) {
        size_t start = data[i + 4], length = data[i + 5];
        if (!length || length % 3 || length > GPU_PAGE || start > capacity ||
            length > capacity - start || length > mesh_gpu.indices - total) return 0;
        total += length;
    }
    return mesh_update(GPU_CLUSTERS, 0, data, n);
}

// The device reads immutable box words after the writable depth prefix.
// The same odd-grid layout is baked into both Blood shader sources.
int32_t roina_gpu_pyramid(const float *boxes, size_t n, const int32_t *widths, size_t levels) {
    if (!mesh_gpu.reserve || mesh_gpu.widths[0] || !boxes || n != 6 * mesh_gpu.count ||
        !widths || levels != GPU_LEVELS) return 0;
    for (size_t i = 0; i < levels; ++i) {
        if (widths[i] != (i ? (widths[i-1]+1)/2 : 161)) return 0;
    }
    mesh_storage(GPU_HIZ, GPU_DEPTH_WORDS + n, NULL);
    pBufferSubData(GL_SHADER_STORAGE_BUFFER, GPU_DEPTH_WORDS * sizeof(float),
                   (GLsizeiptr)(n * sizeof(float)), boxes);
    if (!gl_ok("depth bank")) return 0;
    memcpy(mesh_gpu.widths, widths, sizeof mesh_gpu.widths);
    if (host.profile.active) host.profile.bytes += n * sizeof(float);
    return 1;
}

int32_t roina_gpu_draw(int32_t first, const float *model, size_t n, int32_t all,
                       const float *planes, size_t count) {
    if (!mesh_gpu.count || first != mesh_gpu.first || !model || n != 16 || all < 0 || all > 3 ||
        (all == 2 && (!planes || count != 20)) ||
        (all == 3 && (!mesh_gpu.widths[0] || !planes || count < 20 || count > 160 ||
                      count % 20 != 0 || planes[17] != (float)(count / 20))))
        return 0;
    pUseProgram(mesh_gpu.program);
    pUniformMatrix4fv(mesh_gpu.model, 1, GL_FALSE, model);
    pUniform1i(mesh_gpu.bypass, all);
    if (all >= 2) pUniform4fv(mesh_gpu.cover, (GLsizei)(count / 4), planes);
    if (all == 3) {
        // One dispatch per level. Each group covers a column, so the
        // shader can recover the current level from gl_NumWorkGroups.x.
        pUniform1i(mesh_gpu.phase, 2);
        for (size_t i = 0; i < GPU_LEVELS; ++i) {
            pMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
            pDispatchCompute((GLuint)mesh_gpu.widths[i], 1, 1);
        }
    }
    pUniform1i(mesh_gpu.phase, 0);
    // Consecutive draws reuse the same command and compact index buffers.
    pMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
    pDispatchCompute(1, 1, 1);
    pMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
    pUniform1i(mesh_gpu.phase, 1);
    pDispatchCompute(mesh_gpu.count, 1, 1);
    pMemoryBarrier(GL_COMMAND_BARRIER_BIT | GL_ELEMENT_ARRAY_BARRIER_BIT);
    pUseProgram((GLuint)mesh_gpu.render);
    pUniformMatrix4fv(host.model, 1, GL_FALSE, model);
    pBindVertexArray(mesh_gpu.vao);
    pBindBuffer(GL_DRAW_INDIRECT_BUFFER, mesh_gpu.storage[GPU_ARGS]);
    pDrawElementsIndirect(GL_TRIANGLES, GL_UNSIGNED_INT, NULL);
    if (host.profile.active) ++host.profile.draws;
    return gl_ok("indirect draw") && (!mesh_gpu.verify || mesh_readback());
}
