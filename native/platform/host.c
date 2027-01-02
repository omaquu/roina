// One SDL2 window and one GL core context (3.3 baseline), owned by Blood's main thread.
// No borrowed slice survives a call. No GL import library or generated loader.
#ifdef ROINA_NETWORK
#include "netplay.h"
#endif
#define SDL_MAIN_HANDLED
#include "SDL.h"
#include "SDL_opengl.h"
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Include core 1.x entry points too: Windows only exports 1.1 from opengl32.
// Use APIENTRY for every procedure, including callbacks resolved at runtime.
#define GL_PROCS(X) \
    X(const GLubyte *, GetString, (GLenum)) \
    X(GLenum, GetError, (void)) \
    X(void, Enable, (GLenum)) \
    X(void, DepthFunc, (GLenum)) \
    X(void, Clear, (GLbitfield)) \
    X(void, Viewport, (GLint, GLint, GLsizei, GLsizei)) \
    X(void, Uniform1i, (GLint, GLint)) \
    X(void, ActiveTexture, (GLenum)) \
    X(void, GenTextures, (GLsizei, GLuint *)) \
    X(void, DeleteTextures, (GLsizei, const GLuint *)) \
    X(void, BindTexture, (GLenum, GLuint)) \
    X(void, TexParameteri, (GLenum, GLenum, GLint)) \
    X(void, TexImage2D, (GLenum, GLint, GLint, GLsizei, GLsizei, GLint, GLenum, GLenum, const void *)) \
    X(void, TexSubImage2D, (GLenum, GLint, GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, const void *)) \
    X(void, PixelStorei, (GLenum, GLint)) \
    X(void, ReadPixels, (GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, void *)) \
    X(GLuint, CreateShader, (GLenum)) \
    X(void, ShaderSource, (GLuint, GLsizei, const GLchar *const *, const GLint *)) \
    X(void, CompileShader, (GLuint)) \
    X(void, GetShaderiv, (GLuint, GLenum, GLint *)) \
    X(void, GetShaderInfoLog, (GLuint, GLsizei, GLsizei *, GLchar *)) \
    X(void, DeleteShader, (GLuint)) \
    X(GLuint, CreateProgram, (void)) \
    X(void, AttachShader, (GLuint, GLuint)) \
    X(void, LinkProgram, (GLuint)) \
    X(void, GetProgramiv, (GLuint, GLenum, GLint *)) \
    X(void, GetProgramInfoLog, (GLuint, GLsizei, GLsizei *, GLchar *)) \
    X(void, UseProgram, (GLuint)) \
    X(GLuint, GetUniformBlockIndex, (GLuint, const GLchar *)) \
    X(void, GetActiveUniformBlockiv, (GLuint, GLuint, GLenum, GLint *)) \
    X(void, UniformBlockBinding, (GLuint, GLuint, GLuint)) \
    X(GLint, GetUniformLocation, (GLuint, const GLchar *)) \
    X(void, UniformMatrix4fv, (GLint, GLsizei, GLboolean, const GLfloat *)) \
    X(void, GenBuffers, (GLsizei, GLuint *)) \
    X(void, DeleteBuffers, (GLsizei, const GLuint *)) \
    X(void, BindBuffer, (GLenum, GLuint)) \
    X(void, BindBufferBase, (GLenum, GLuint, GLuint)) \
    X(void, BufferData, (GLenum, GLsizeiptr, const void *, GLenum)) \
    X(void, BufferSubData, (GLenum, GLintptr, GLsizeiptr, const void *)) \
    X(void, GenVertexArrays, (GLsizei, GLuint *)) \
    X(void, DeleteVertexArrays, (GLsizei, const GLuint *)) \
    X(void, BindVertexArray, (GLuint)) \
    X(void, EnableVertexAttribArray, (GLuint)) \
    X(void, VertexAttribPointer, (GLuint, GLint, GLenum, GLboolean, GLsizei, const void *)) \
    X(void, MultiDrawElements, (GLenum, const GLsizei *, GLenum, const void *const *, GLsizei)) \
    X(void, DrawElements, (GLenum, GLsizei, GLenum, const void *)) \
    X(void, DrawArrays, (GLenum, GLint, GLsizei))

#define DECLARE(result, name, args) static result (APIENTRY *p##name) args;
GL_PROCS(DECLARE)

// Keep optional profiling symbols out of the mandatory GL loader.
#define TIMER_PROCS(X) \
    X(void, GetQueryiv, (GLenum, GLenum, GLint *)) \
    X(void, GenQueries, (GLsizei, GLuint *)) \
    X(void, DeleteQueries, (GLsizei, const GLuint *)) \
    X(void, QueryCounter, (GLuint, GLenum)) \
    X(void, GetQueryObjectiv, (GLuint, GLenum, GLint *)) \
    X(void, GetQueryObjectui64v, (GLuint, GLenum, GLuint64 *))
TIMER_PROCS(DECLARE)

static int load_gl(void) {
#define LOAD(result, name, args) \
    p##name = (result (APIENTRY *) args) SDL_GL_GetProcAddress("gl" #name); \
    if (!p##name) { fprintf(stderr, "Missing gl%s\n", #name); return 0; }
    GL_PROCS(LOAD)
#undef LOAD
    return 1;
}

enum { MESH_LIMIT = 256, FRAME_FLOATS = 48, QUERY_SLOTS = 4 };
enum { GEO_BYTES = 12288 };
typedef struct {
    int active, checked, supported, recording;
    int32_t frame;
    uint64_t bytes, draws;
    double upload_seconds;
    GLuint queries[2*QUERY_SLOTS];
    int32_t labels[QUERY_SLOTS];
    int head, count;
} Profile;

static struct {
    SDL_Window *window;
    SDL_GLContext context;
    SDL_GameController *pad;
    SDL_AudioDeviceID audio;
    int pad_init, audio_tried;
    GLint model;
    GLuint frame, lights;
    GLuint plane;
    int plane_w, plane_h;
    GLuint bank, elements, shared_vao;
    size_t vertices, capacity, used;
    int paged, page_base;
    // Indexed ranges borrow the shared VAO until context teardown.
    struct { GLuint vao, vbo; GLsizei count; int indexed; uintptr_t offset; } mesh[MESH_LIMIT];
    Profile profile;
} host;
#ifdef ROINA_VULKAN
#include "device.h"
#endif

static int gl_ok(const char *operation) {
    GLenum error = pGetError();
    if (error == GL_NO_ERROR) return 1;
    fprintf(stderr, "OpenGL %s failed (0x%x)\n", operation, error);
    return 0;
}

static int init_timers(void) {
#define LOAD_TIMER(result, name, args) \
    p##name = (result (APIENTRY *) args) SDL_GL_GetProcAddress("gl" #name); \
    if (!p##name) return 0;
    TIMER_PROCS(LOAD_TIMER)
#undef LOAD_TIMER
    GLint bits = 0;
    pGetQueryiv(GL_TIMESTAMP, GL_QUERY_COUNTER_BITS, &bits);
    if (!gl_ok("timestamp support") || bits <= 0) return 0;
    pGenQueries(2*QUERY_SLOTS, host.profile.queries);
    return gl_ok("timestamp allocation");
}

void roina_profile_begin(int32_t frame) {
#ifdef ROINA_VULKAN
    host.profile = (Profile){.frame=frame, .active=1};
    return;
#endif
    if (!host.context) return;
    Profile *p = &host.profile;
    if (p->supported && frame <= p->frame) {
        // A new trace in the same context must not inherit old samples.
        pDeleteQueries(2*QUERY_SLOTS, p->queries);
        memset(p, 0, sizeof *p);
    }
    if (!p->checked) {
        p->checked = 1;
        p->supported = init_timers();
    }
    p->frame = frame;
    p->bytes = p->draws = 0;
    p->upload_seconds = 0;
    p->active = 1;
    p->recording = 0;
}

// GPU interval runs from frame setup to the last draw, excluding swap.
// Skip a sample on saturation. Never overwrite an unread timestamp pair.
static void start_timer(Profile *p) {
    if (!p->supported || p->frame <= 0 || p->recording || p->count == QUERY_SLOTS) return;
    int slot = (p->head + p->count) % QUERY_SLOTS;
    p->labels[slot] = p->frame;
    pQueryCounter(p->queries[2*slot], GL_TIMESTAMP);
    p->recording = 1;
}

static void stop_timer(Profile *p) {
    if (!p->recording) return;
    int slot = (p->head + p->count) % QUERY_SLOTS;
    pQueryCounter(p->queries[2*slot+1], GL_TIMESTAMP);
    p->recording = 0;
    ++p->count;
}

void roina_profile_end(double *stats, size_t n) {
    Profile *p = &host.profile;
    stop_timer(p);
    int active = p->active;
    p->active = 0;
    if (!stats) return;
    for (size_t i = 0; i < n; ++i) stats[i] = (i == 3 || i == 4) ? -1 : 0;
    if (!active || n < 6) return;
    stats[0] = (double)p->bytes;
    stats[1] = p->upload_seconds;
    stats[2] = (double)p->draws;
    stats[5] = p->supported;
    if (!p->count || p->labels[p->head] == p->frame) return;
    const GLuint *pair = &p->queries[2*p->head];
    GLint ready = 0;
    pGetQueryObjectiv(pair[1], GL_QUERY_RESULT_AVAILABLE, &ready);
    if (!ready) return;
    pGetQueryObjectiv(pair[0], GL_QUERY_RESULT_AVAILABLE, &ready);
    if (!ready) return;
    GLuint64 start = 0, end = 0;
    pGetQueryObjectui64v(pair[0], GL_QUERY_RESULT, &start);
    pGetQueryObjectui64v(pair[1], GL_QUERY_RESULT, &end);
    if (end >= start) {
        stats[3] = (double)(end - start) * 1e-9;
        stats[4] = p->labels[p->head];
    }
    p->head = (p->head + 1) % QUERY_SLOTS;
    --p->count;
}

void roina_trace(const uint8_t *data, size_t n) {
    if (!data || !n) return;
    fwrite(data, 1, n, stdout);
    fputc('\n', stdout);
    fflush(stdout);
}

double roina_now(void) {
    return (double)SDL_GetPerformanceCounter() / (double)SDL_GetPerformanceFrequency();
}

static GLuint compile(GLenum type, const uint8_t *bytes, size_t n) {
    if (!bytes || !n || n > INT_MAX) return 0;
    GLuint shader = pCreateShader(type);
    const GLchar *source = (const GLchar *)bytes;
    GLint length = (GLint)n, ok = 0;
    pShaderSource(shader, 1, &source, &length);
    pCompileShader(shader);
    pGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char log[4096] = {0};
        pGetShaderInfoLog(shader, sizeof log, NULL, log);
        const char *kind = type == GL_VERTEX_SHADER ? "Vertex" :
                           type == GL_FRAGMENT_SHADER ? "Fragment" : "Compute";
        fprintf(stderr, "%s shader: %s\n", kind, log);
        pDeleteShader(shader);
        return 0;
    }
    return shader;
}

static void draw_geometry(int id) {
    pBindVertexArray(host.mesh[id].vao);
    if (host.mesh[id].indexed) pDrawElements(GL_TRIANGLES, host.mesh[id].count, GL_UNSIGNED_SHORT, (const void *)host.mesh[id].offset);
    else pDrawArrays(GL_TRIANGLES, 0, host.mesh[id].count);
}

// The caller has validated every ID. Both terrain passes use this same
// submission path. The original, unindexed client retains separate VAOs.
static void draw_group(const int32_t *ids, size_t count) {
    GLsizei sizes[MESH_LIMIT];
    const void *offsets[MESH_LIMIT];
    for (size_t i = 0; i < count; ++i) {
        int id = ids[i];
        if (!host.mesh[id].indexed) {
            for (size_t j = 0; j < count; ++j) draw_geometry(ids[j]);
            if (host.profile.active) host.profile.draws += count;
            return;
        }
        sizes[i] = host.mesh[id].count;
        offsets[i] = (const void *)host.mesh[id].offset;
    }
    pBindVertexArray(host.shared_vao);
    pMultiDrawElements(GL_TRIANGLES, sizes, GL_UNSIGNED_SHORT, offsets, (GLsizei)count);
    if (host.profile.active) ++host.profile.draws;
}

int32_t roina_draw_group(const int32_t *ids, size_t count, const float *model, size_t n) {
#ifdef ROINA_VULKAN
    if (!ids || !count || count > MESH_LIMIT || !model || n != 16) return 0;
    for (size_t i=0; i<count; i++)
        if (ids[i]<0 || ids[i]>=MESH_LIMIT || !host.mesh[ids[i]].count) return 0;
    for (size_t i=0; i<count; i++) if (!v_draw(ids[i],model,n)) return 0;
    return 1;
#endif
    if (!host.context || !ids || !count || count > MESH_LIMIT || !model || n != 16) return 0;
    for (size_t i = 0; i < count; ++i)
        if (ids[i] < 0 || ids[i] >= MESH_LIMIT || !host.mesh[ids[i]].count) return 0;
    pUniformMatrix4fv(host.model, 1, GL_FALSE, model);
    draw_group(ids,count);
    return 1;
}

#if defined(ROINA_SHADOW) && !defined(ROINA_VULKAN)
#include "shadow.h"
#endif
#ifdef ROINA_VT
#include "vt.h"
#endif
#ifdef ROINA_COMPUTE
static void bind_attributes(void);
#include "mesh-compute.h"
#endif

static int pipeline(const uint8_t *vs, size_t nv, const uint8_t *fs, size_t nf) {
    GLuint vertex = compile(GL_VERTEX_SHADER, vs, nv);
    GLuint fragment = compile(GL_FRAGMENT_SHADER, fs, nf);
    if (!vertex || !fragment) return 0;
    GLuint program = pCreateProgram();
    pAttachShader(program, vertex);
    pAttachShader(program, fragment);
    pLinkProgram(program);
    pDeleteShader(vertex);
    pDeleteShader(fragment);
    GLint ok = 0;
    pGetProgramiv(program, GL_LINK_STATUS, &ok);
    if (!ok) {
        char log[4096] = {0};
        pGetProgramInfoLog(program, sizeof log, NULL, log);
        fprintf(stderr, "Shader link: %s\n", log);
        return 0;
    }
    pUseProgram(program);
    GLint plane_unit = pGetUniformLocation(program, "roinaPlane");
    if (plane_unit >= 0) pUniform1i(plane_unit, 2);
    host.model = pGetUniformLocation(program, "model");
    GLuint block = pGetUniformBlockIndex(program, "Frame");
    GLint bytes = 0;
    if (block != GL_INVALID_INDEX)
        pGetActiveUniformBlockiv(program, block, GL_UNIFORM_BLOCK_DATA_SIZE, &bytes);
    if (host.model < 0 || bytes <= 0 || bytes > FRAME_FLOATS * (GLint)sizeof(float)) {
        fprintf(stderr, "Expected model and a Frame block of up to 192 bytes\n");
        return 0;
    }
    pUniformBlockBinding(program, block, 0);
    GLuint lighting = pGetUniformBlockIndex(program, "Lighting");
    if (lighting != GL_INVALID_INDEX) {
        pGetActiveUniformBlockiv(program, lighting, GL_UNIFORM_BLOCK_DATA_SIZE, &bytes);
        if (bytes != 512) {
            fprintf(stderr, "Expected a 512-byte Lighting block\n");
            return 0;
        }
        pUniformBlockBinding(program, lighting, 1);
        pGenBuffers(1, &host.lights);
        pBindBuffer(GL_UNIFORM_BUFFER, host.lights);
        const float dark[128] = {0};
        pBufferData(GL_UNIFORM_BUFFER, sizeof dark, dark, GL_DYNAMIC_DRAW);
        pBindBufferBase(GL_UNIFORM_BUFFER, 1, host.lights);
    }
    pGenBuffers(1, &host.frame);
    pBindBuffer(GL_UNIFORM_BUFFER, host.frame);
    pBufferData(GL_UNIFORM_BUFFER, FRAME_FLOATS * sizeof(float), NULL, GL_DYNAMIC_DRAW);
    pBindBufferBase(GL_UNIFORM_BUFFER, 0, host.frame);
    pEnable(GL_DEPTH_TEST);
    pDepthFunc(GL_LEQUAL);
    return gl_ok("pipeline");
}

void roina_live_cancel(void);

void roina_close(void) {
#ifdef ROINA_NETWORK
    roina_net_close();
#endif
    roina_live_cancel();
    if (host.plane) pDeleteTextures(1, &host.plane);
#ifdef ROINA_VULKAN
    v_close();
#endif
    if (host.audio) SDL_CloseAudioDevice(host.audio);
    if (host.pad) SDL_GameControllerClose(host.pad);
#if defined(ROINA_SHADOW) && !defined(ROINA_VULKAN)
    shadow_close();
#endif
#ifdef ROINA_VT
    vt_close();
#endif
#ifdef ROINA_COMPUTE
    mesh_gpu_close();
#endif
    if (host.lights) pDeleteBuffers(1, &host.lights);
    if (host.frame) pDeleteBuffers(1, &host.frame);
    if (host.shared_vao) pDeleteVertexArrays(1, &host.shared_vao);
    if (host.elements) pDeleteBuffers(1, &host.elements);
    if (host.bank) pDeleteBuffers(1, &host.bank);
    if (host.profile.supported) pDeleteQueries(2*QUERY_SLOTS, host.profile.queries);
    // All GL resources, including partial uploads, are private to this context.
    if (host.context) SDL_GL_DeleteContext(host.context);
    if (host.window) SDL_DestroyWindow(host.window);
    memset(&host, 0, sizeof host);
    SDL_Quit();
}

int32_t roina_open(int32_t width, int32_t height, const uint8_t *vs, size_t nv,
                   const uint8_t *fs, size_t nf) {
    if (host.window || width <= 0 || height <= 0) return 0;
    SDL_SetMainReady();
    if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_TIMER) != 0) goto fail;
#ifdef ROINA_VULKAN
    if (!v_open(width,height)) goto fail;
    return 1;
#endif
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 24);
    host.window = SDL_CreateWindow("Roina", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
        width, height, SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI);
    if (!host.window) goto fail;
#ifdef ROINA_COMPUTE
    host.context = mesh_context(host.window);
#else
    host.context = SDL_GL_CreateContext(host.window);
#endif
    if (!host.context) goto fail;
    if (!load_gl() || !pipeline(vs, nv, fs, nf)) {
        roina_close();
        return 0;
    }
    SDL_GL_SetSwapInterval(1);
    fprintf(stderr, "SDL %s, OpenGL %s, %s\n", SDL_GetCurrentVideoDriver(),
        (const char *)pGetString(GL_VERSION), (const char *)pGetString(GL_RENDERER));
    return 1;
fail:
    fprintf(stderr, "SDL startup: %s\n", SDL_GetError());
    roina_close();
    return 0;
}

void roina_mesh_flags(uint8_t *ready, size_t n) {
    if (!ready || n > MESH_LIMIT) return;
    for (size_t i = 0; i < n; ++i) ready[i] = host.mesh[i].count > 0;
#ifdef ROINA_COMPUTE
    for (size_t i = 0; i < n; ++i) if (mesh_reserved((int)i)) ready[i] = 1;
#endif
}

void roina_mesh_release(int32_t id) {
#ifdef ROINA_VULKAN
    if (id<0 || id>=MESH_LIMIT || !vk.device) return;
    if (vk.recording && vk.used[id]) { vk.failed=1; return; }
    v_release(&vk.vertices[id]);
    host.mesh[id].count=0;
    return;
#endif
    if (!host.context || id < 0 || id >= MESH_LIMIT) return;
    if (!host.mesh[id].indexed && host.mesh[id].vao) pDeleteVertexArrays(1, &host.mesh[id].vao);
    if (host.mesh[id].vbo) pDeleteBuffers(1, &host.mesh[id].vbo);
    memset(&host.mesh[id], 0, sizeof host.mesh[id]);
}

static void bind_attributes(void) {
    for (GLuint i = 0; i < 3; i++) {
        pEnableVertexAttribArray(i);
        pVertexAttribPointer(i, i == 2 ? 4 : 3, GL_FLOAT, GL_FALSE,
            10 * sizeof(float), (const void *)(uintptr_t)(i * 3 * sizeof(float)));
    }
}

// Share a vertex bank across meshes. Its prefix is immutable. 0xffff is reserved
// for fixed-index primitive restart in WebGL 2, also excluded on desktop.
static int create_vertex_bank(const float *data, size_t n, int32_t capacity, size_t vertices) {
#ifdef ROINA_COMPUTE
    if (roina_gpu_enabled()) return 0;
#endif
    if (capacity <= 0 || capacity > INT_MAX / 2 || capacity % 3) return 0;
    if (!host.context || host.bank || !data || !n || n % 10 || n / 10 > vertices || vertices > UINT16_MAX) return 0;
    double start = host.profile.active ? roina_now() : 0;
    pGenVertexArrays(1, &host.shared_vao);
    pBindVertexArray(host.shared_vao);
    pGenBuffers(1, &host.bank);
    pBindBuffer(GL_ARRAY_BUFFER, host.bank);
    if (n/10 < vertices) {
        pBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)(vertices*40), NULL, GL_DYNAMIC_DRAW);
        pBufferSubData(GL_ARRAY_BUFFER, 0, (GLsizeiptr)(n*sizeof(float)), data);
    } else {
        pBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)(n * sizeof(float)), data, GL_STATIC_DRAW);
    }
    bind_attributes();
    pGenBuffers(1, &host.elements);
    pBindBuffer(GL_ELEMENT_ARRAY_BUFFER, host.elements);
    pBufferData(GL_ELEMENT_ARRAY_BUFFER, (GLsizeiptr)(capacity * 2), NULL, GL_STATIC_DRAW);
    if (!gl_ok("vertex bank") || !host.bank || !host.elements || !host.shared_vao) return 0;
    host.capacity = (size_t)capacity;
    host.vertices = vertices;
    if (host.profile.active) {
        host.profile.upload_seconds += roina_now() - start;
        host.profile.bytes += n * sizeof(float);
    }
    return 1;
}

int32_t roina_vertex_bank(const float *data, size_t n, int32_t capacity) {
    return create_vertex_bank(data, n, capacity, n/10);
}

static int upload_indices(size_t start_index, const uint16_t *data, size_t n) {
    if (!data || !n || n % 3 || start_index > host.capacity || n > host.capacity - start_index) return 0;
    for (size_t i = 0; i < n; ++i) if (data[i] >= host.vertices) return 0;
    double start = host.profile.active ? roina_now() : 0;
    pBindVertexArray(host.shared_vao);
    pBufferSubData(GL_ELEMENT_ARRAY_BUFFER, (GLintptr)(start_index * 2), (GLsizeiptr)(n * 2), data);
    if (!gl_ok("index upload")) return 0;
    if (host.profile.active) {
        host.profile.upload_seconds += roina_now() - start;
        host.profile.bytes += n * sizeof(uint16_t);
    }
    return 1;
}

static void index_range(int id, size_t start_index, size_t n) {
    host.mesh[id].vao = host.shared_vao;
    host.mesh[id].offset = start_index * 2;
    host.mesh[id].indexed = 1;
    host.mesh[id].count = (GLsizei)n;
}

int32_t roina_indexed(int32_t id, const uint16_t *data, size_t n) {
    if (!host.vertices || host.paged || id < 0 || id >= MESH_LIMIT || host.mesh[id].vao ||
        !upload_indices(host.used, data, n)) return 0;
    index_range(id, host.used, n);
    host.used += n;
    return 1;
}

#ifdef ROINA_COMPUTE
int32_t roina_detail_page(int32_t id, int32_t slot, const uint16_t *data, size_t n) {
    if (slot < 0 || slot >= 8 || id < 0 || id >= 255 || !data || !n || n > GPU_PAGE || n % 3) return 0;
    size_t offset = (size_t)slot * GPU_PAGE;
    if (roina_gpu_enabled()) {
        if (!mesh_gpu.reserve) return 0;
        uint32_t words[GPU_PAGE];
        for (size_t i = 0; i < n; ++i) {
            if (data[i] >= mesh_gpu.vertices) return 0;
            words[i] = data[i];
        }
        return mesh_update(GPU_SOURCE, mesh_gpu.base + offset, words, n);
    }
    if (!host.bank || host.capacity != host.used + GPU_RESERVE) return 0;
    size_t start = host.used + offset;
    if (host.mesh[id].vao && (!host.mesh[id].indexed || host.mesh[id].offset != start * 2)) return 0;
    if (!upload_indices(start, data, n)) return 0;
    index_range(id, start, n);
    host.paged = 1;
    return 1;
}
#endif

#ifdef ROINA_GEO
// One contiguous transfer publishes four draws. The first page fixes the
// correspondence between IDs and offsets, even if it arrives out of order.
int32_t roina_index_page(int32_t first, int32_t offset, const uint16_t *data, size_t n) {
    enum { RANGES = 4, PAGE = GEO_BYTES / 2, STRIDE = PAGE / RANGES };
    if (!host.vertices || first < 0 || first > MESH_LIMIT - RANGES ||
        offset < 0 || offset % PAGE || n != PAGE) return 0;
    int base = first - (offset / PAGE) * RANGES;
    if (base < 0 || (host.paged && base != host.page_base)) return 0;
    size_t index = host.used + (size_t)offset;
    if (index > host.capacity || n > host.capacity - index) return 0;
    for (int i = 0; i < RANGES; ++i) {
        int id = first + i;
        if (host.mesh[id].vao && (!host.mesh[id].indexed ||
            host.mesh[id].offset != 2 * (index + i * STRIDE))) return 0;
    }
    if (!upload_indices(index, data, n)) {
        // A driver error can leave the destination contents indeterminate.
        for (int i = 0; i < RANGES; ++i) memset(&host.mesh[first+i], 0, sizeof host.mesh[0]);
        return 0;
    }
    host.paged = 1;
    host.page_base = base;
    for (int i = 0; i < RANGES; ++i) index_range(first+i, index+i*STRIDE, STRIDE);
    return 1;
}
#endif

int32_t roina_mesh(int32_t id, const float *data, size_t n) {
#ifdef ROINA_VULKAN
    if (!vk.device || id<0 || id>=MESH_LIMIT || !data || !n || n%30 || n/10>INT_MAX ||
        n>SIZE_MAX/4 || (vk.recording && vk.used[id])) return 0;
    double then = host.profile.active ? roina_now() : 0;
    // A failed resize may release the old allocation. Never publish its count.
    host.mesh[id].count=0;
    if (!v_buffer(&vk.vertices[id],n*4,VK_BUFFER_USAGE_VERTEX_BUFFER_BIT)) return 0;
    memcpy(vk.vertices[id].mapped,data,n*4);
    host.mesh[id].count=(int)(n/10);
    if (host.profile.active) {
        host.profile.upload_seconds += roina_now()-then;
        host.profile.bytes += n*4;
    }
    return 1;
#endif
#ifdef ROINA_COMPUTE
    if (mesh_reserved(id)) return 0;
#endif
    if (!host.context || id < 0 || id >= MESH_LIMIT || !data || !n || n % 30 ||
        host.mesh[id].indexed || n > PTRDIFF_MAX / sizeof(float) || n / 10 > INT_MAX) return 0;
    double start = host.profile.active ? roina_now() : 0;
    if (!host.mesh[id].vao) {
        pGenVertexArrays(1, &host.mesh[id].vao);
        pGenBuffers(1, &host.mesh[id].vbo);
    }
    pBindVertexArray(host.mesh[id].vao);
    pBindBuffer(GL_ARRAY_BUFFER, host.mesh[id].vbo);
    pBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)(n * sizeof(float)), data, GL_STATIC_DRAW);
    bind_attributes();
    host.mesh[id].count = gl_ok("upload") ? (GLsizei)(n / 10) : 0;
    if (host.profile.active) {
        host.profile.upload_seconds += roina_now() - start;
        if (host.mesh[id].count) host.profile.bytes += n * sizeof(float);
    }
    return host.mesh[id].count > 0;
}

int32_t roina_lights(const float *data, size_t n) {
#ifdef ROINA_VULKAN
    if (!vk.lights.mapped || !data || n!=128) return 0;
    memcpy(vk.lights.mapped,data,512);
    if (host.profile.active) host.profile.bytes+=512;
    return 1;
#endif
    if (!host.context || !host.lights || !data || n != 128) return 0;
    double start = host.profile.active ? roina_now() : 0;
    pBindBuffer(GL_UNIFORM_BUFFER, host.lights);
    pBufferSubData(GL_UNIFORM_BUFFER, 0, 512, data);
    pBindBuffer(GL_UNIFORM_BUFFER, host.frame);
    if (host.profile.active) {
        host.profile.bytes += 512;
        host.profile.upload_seconds += roina_now() - start;
    }
    return gl_ok("lighting update");
}

void roina_begin(const float *frame, size_t n) {
#ifdef ROINA_VULKAN
    if (!v_begin(frame,n)) vk.failed=1;
    return;
#endif
    if (!host.context || !frame || n != FRAME_FLOATS) return;
    if (host.profile.active) start_timer(&host.profile);
    int w, h;
    SDL_GL_GetDrawableSize(host.window, &w, &h);
    pViewport(0, 0, w, h);
    pBufferSubData(GL_UNIFORM_BUFFER, 0, FRAME_FLOATS * sizeof(float), frame);
    pClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
}

void roina_draw(int32_t id, const float *model, size_t n) {
#ifdef ROINA_VULKAN
    if (!v_draw(id,model,n)) vk.failed=1;
    return;
#endif
    if (!host.context || id < 0 || id >= MESH_LIMIT || !host.mesh[id].count || !model || n != 16) return;
    pUniformMatrix4fv(host.model, 1, GL_FALSE, model);
    draw_geometry(id);
    if (host.profile.active) ++host.profile.draws;
}

void roina_present(void) {
#ifdef ROINA_VULKAN
    if (vk.recording && !v_finish(0)) vk.failed=1;
    return;
#endif
    if (host.profile.active) stop_timer(&host.profile);
    if (host.context) SDL_GL_SwapWindow(host.window);
}

// SDL copies the slice before returning. Never back up more than 250 ms.
int32_t roina_sound(const float *pcm, size_t n) {
    enum { RATE = 48000, LIMIT = RATE * 2 / 4 };
    if (!n) {
        if (host.audio) SDL_ClearQueuedAudio(host.audio);
        return 1;
    }
    if (!host.window || !pcm || n % 2 || n > LIMIT) return 0;
    if (!host.audio_tried) {
        host.audio_tried = 1;
        if (SDL_InitSubSystem(SDL_INIT_AUDIO) != 0) return 0;
        SDL_AudioSpec spec = {0};
        spec.freq = RATE;
        spec.format = AUDIO_F32SYS;
        spec.channels = 2;
        spec.samples = 512;
        host.audio = SDL_OpenAudioDevice(NULL, 0, &spec, NULL, 0);
        if (host.audio) SDL_PauseAudioDevice(host.audio, 0);
    }
    if (!host.audio || SDL_GetQueuedAudioSize(host.audio) > (LIMIT - n) * sizeof(float)) return 0;
    return SDL_QueueAudio(host.audio, pcm, (Uint32)(n * sizeof(float))) == 0;
}

static void read_pad(int32_t *keys) {
    // Translate SDL's button order to standard Gamepad API indices.
    static const SDL_GameControllerButton buttons[] = {
        SDL_CONTROLLER_BUTTON_A, SDL_CONTROLLER_BUTTON_B,
        SDL_CONTROLLER_BUTTON_X, SDL_CONTROLLER_BUTTON_Y,
        SDL_CONTROLLER_BUTTON_BACK, SDL_CONTROLLER_BUTTON_START,
        SDL_CONTROLLER_BUTTON_DPAD_UP, SDL_CONTROLLER_BUTTON_DPAD_DOWN,
        SDL_CONTROLLER_BUTTON_DPAD_LEFT, SDL_CONTROLLER_BUTTON_DPAD_RIGHT
    };
    static const int bits[] = {0, 1, 2, 3, 8, 9, 12, 13, 14, 15};
    keys[10] = keys[11] = keys[12] = keys[13] = 0;
    if (!host.pad_init) host.pad_init = SDL_InitSubSystem(SDL_INIT_GAMECONTROLLER) == 0 ? 1 : -1;
    if (host.pad_init < 0) return;
    if (host.pad && !SDL_GameControllerGetAttached(host.pad)) {
        SDL_GameControllerClose(host.pad);
        host.pad = NULL;
    }
    if (!host.pad) {
        int count = SDL_NumJoysticks();
        for (int i = 0; !host.pad && i < count; i++) {
            if (SDL_IsGameController(i)) host.pad = SDL_GameControllerOpen(i);
        }
    }
    if (!host.pad) return;
    keys[10] = 1;
    int x = SDL_GameControllerGetAxis(host.pad, SDL_CONTROLLER_AXIS_LEFTX);
    int y = SDL_GameControllerGetAxis(host.pad, SDL_CONTROLLER_AXIS_LEFTY);
    keys[11] = x < -32767 ? -32767 : x;
    keys[12] = y < -32767 ? -32767 : y;
    for (size_t i = 0; i < sizeof buttons / sizeof buttons[0]; i++) {
        if (SDL_GameControllerGetButton(host.pad, buttons[i])) keys[13] |= 1 << bits[i];
    }
}

void roina_input(int32_t *keys, size_t n) {
    if (!keys || n < 10) return;
    keys[2] = 1;
    if (!host.window) return;
    int quit = 0, space = 0, taps = 0, arrows = 0, w, h;
    const int modifiers = KMOD_CTRL | KMOD_ALT | KMOD_GUI;
    SDL_Event e;
    while (SDL_PollEvent(&e)) {
        if (e.type == SDL_QUIT || (e.type == SDL_WINDOWEVENT && e.window.event == SDL_WINDOWEVENT_CLOSE))
            quit = 1;
        // Keep taps that start and end between polls for one input frame.
        if (e.type == SDL_KEYDOWN && !e.key.repeat) {
            SDL_Scancode code = e.key.keysym.scancode;
            if (code >= SDL_SCANCODE_A && code <= SDL_SCANCODE_Z && !(e.key.keysym.mod & modifiers))
                taps |= 1 << (code - SDL_SCANCODE_A);
            if (code == SDL_SCANCODE_UP) arrows |= 1;
            if (code == SDL_SCANCODE_DOWN) arrows |= 2;
            if (code == SDL_SCANCODE_LEFT) arrows |= 4;
            if (code == SDL_SCANCODE_RIGHT) arrows |= 8;
            if (code == SDL_SCANCODE_ESCAPE) quit = 1;
            if (code == SDL_SCANCODE_SPACE) space = 1;
        }
        if (e.type == SDL_WINDOWEVENT && e.window.event == SDL_WINDOWEVENT_FOCUS_LOST)
            arrows = taps = space = 0;
    }
#ifdef ROINA_VULKAN
    if (vk.failed) { fprintf(stderr,"Vulkan frame failed\n"); return; }
    v_size(&w,&h);
#else
    SDL_GL_GetDrawableSize(host.window, &w, &h);
#endif
    const Uint8 *k = SDL_GetKeyboardState(NULL);
    keys[0] = w;
    keys[1] = h;
    keys[2] = quit || k[SDL_SCANCODE_ESCAPE];
    keys[3] = k[SDL_SCANCODE_UP];
    keys[4] = k[SDL_SCANCODE_DOWN];
    keys[5] = k[SDL_SCANCODE_LEFT];
    keys[6] = k[SDL_SCANCODE_RIGHT];
    keys[7] = space || k[SDL_SCANCODE_SPACE];
    keys[8] = keys[9] = 0;
    if (n >= 16) {
        for (int i = 0; i < 4; i++) keys[3+i] |= (arrows >> i) & 1;
        read_pad(keys);
        keys[14] = 0;
        if (!(SDL_GetModState() & modifiers)) {
            for (int i = 0; i < 26; i++) {
                if (k[SDL_SCANCODE_A + i]) keys[14] |= 1 << i;
            }
        }
        keys[15] = taps;
    } else {
        keys[3] |= k[SDL_SCANCODE_W];
        keys[4] |= k[SDL_SCANCODE_S];
        keys[5] |= k[SDL_SCANCODE_A];
        keys[6] |= k[SDL_SCANCODE_D];
        keys[7] |= k[SDL_SCANCODE_P] || (taps & (1 << ('P' - 'A')));
        keys[8] = k[SDL_SCANCODE_R] || (taps & (1 << ('R' - 'A')));
        keys[9] = k[SDL_SCANCODE_C] || (taps & (1 << ('C' - 'A')));
    }
}

void roina_title(const uint8_t *text, size_t n) {
    char value[1024];
    if (!host.window || !text || n >= sizeof value) return;
    memcpy(value, text, n);
    value[n] = 0;
    SDL_SetWindowTitle(host.window, value);
}

int32_t roina_capture(void) {
#ifdef ROINA_VULKAN
    return v_capture();
#endif
    if (!host.context) return 0;
    int w, h;
    SDL_GL_GetDrawableSize(host.window, &w, &h);
    if (w <= 0 || h <= 0 || (size_t)w > SIZE_MAX / 3 / (size_t)h) return 0;
    size_t stride = (size_t)w * 3;
    uint8_t *rgb = malloc(stride * (size_t)h);
    if (!rgb) return 0;
    pPixelStorei(GL_PACK_ALIGNMENT, 1);
    pReadPixels(0, 0, w, h, GL_RGB, GL_UNSIGNED_BYTE, rgb);
    FILE *f = gl_ok("capture") ? fopen("roina.ppm", "wb") : NULL;
    int ok = f && fprintf(f, "P6\n%d %d\n255\n", w, h) > 0;
    // OpenGL starts at the lower left. PPM rows start at the upper left.
    for (int y = h - 1; ok && y >= 0; y--)
        ok = fwrite(rgb + (size_t)y * stride, 1, stride, f) == stride;
    if (f && fclose(f)) ok = 0;
    free(rgb);
    return ok;
}

// Sand uses the scoped Blood pool directly on desktop.
int32_t roina_live_submit(int32_t revision, int32_t count, const int32_t *data, size_t n) {
    (void)revision; (void)count; (void)data; (void)n;
    return 0;
}

#ifdef ROINA_STREAM_WORKERS
// One copied snapshot per batch. Only Blood decides which jobs to submit,
// which revision to accept and when to upload. Device calls stay on the owner.
enum { WORKER_LIMIT = 3, SNAPSHOT_WORDS = 64, RESULT_WORDS = 256 * 1024 };
extern int32_t roina_stream_job(int32_t id, const int32_t *data, size_t n);
typedef struct {
    float *data;
    size_t words;
} JobResult;
typedef struct {
    SDL_Thread *thread;
    SDL_sem *wake;
    _Atomic int done;
    int index;
} Worker;
static struct {
    Worker workers[WORKER_LIMIT];
    _Atomic int stop;
    int active, count, discard;
    int32_t revision, snapshot[SNAPSHOT_WORDS];
    size_t words, ready;
    JobResult results[WORKER_LIMIT];
} stream;

// Each export invocation has one output slot. Blood owns the source slice
// only until this call returns. Keep the copy private until the completion flag.
static _Thread_local JobResult *destination;
int32_t roina_job_result(const float *data, size_t n) {
    JobResult *out = destination;
    if (!out || !data || !n || n > RESULT_WORDS || out->data) return 0;
    out->data = malloc(n * sizeof(float));
    if (!out->data) return 0;
    memcpy(out->data, data, n * sizeof(float));
    out->words = n;
    return 1;
}

static int SDLCALL run_jobs(void *arg) {
    Worker *lane = arg;
    while (!stream.stop) {
        if (SDL_SemWait(lane->wake) != 0) continue;
        if (stream.stop) return 0;
        for (int id = lane->index; id < stream.count; id += stream.active) {
            if (stream.stop) return 0;
            destination = &stream.results[id];
            if (roina_stream_job(id, stream.snapshot, stream.words) != 1)
                destination->words = 0;
            destination = NULL;
        }
        lane->done = 1;
    }
    return 0;
}

// Only clear after every participating lane has published or joined.
static void clear_batch(void) {
    for (int i = 0; i < stream.count; ++i) {
        free(stream.results[i].data);
        stream.results[i] = (JobResult){0};
    }
    stream.active = stream.count = stream.discard = stream.revision = 0;
    stream.ready = 0;
}

void roina_live_cancel(void) {
    stream.stop = 1;
    for (int i = 0; i < WORKER_LIMIT; ++i) {
        Worker *lane = &stream.workers[i];
        if (lane->thread) SDL_SemPost(lane->wake);
    }
    for (int i = 0; i < WORKER_LIMIT; ++i) {
        Worker *lane = &stream.workers[i];
        if (lane->thread) SDL_WaitThread(lane->thread, NULL);
        if (lane->wake) SDL_DestroySemaphore(lane->wake);
    }
    clear_batch();
    memset(&stream, 0, sizeof stream);
}

static int finished(void) {
    for (int i = 0; i < stream.active; ++i)
        if (!stream.workers[i].done) return 0;
    return 1;
}

int32_t roina_stream_capacity(int32_t lanes) {
    if (lanes <= 1) return 0;
    return lanes - 1 < WORKER_LIMIT ? lanes - 1 : WORKER_LIMIT;
}

int32_t roina_stream_submit(int32_t revision, int32_t count, const int32_t *data,
                            size_t n, int32_t lanes) {
    if (stream.discard && finished()) clear_batch();
    if (stream.count) return -1;
    if (revision < 1 || count < 1 || count > WORKER_LIMIT || lanes < 2 ||
        !data || !n || n > SNAPSHOT_WORDS) return 0;
    int available = roina_stream_capacity(lanes);
    int active = available < count ? available : count;
    for (int i = 0; i < active; ++i) {
        Worker *lane = &stream.workers[i];
        if (lane->thread) continue;
        lane->index = i;
        lane->wake = SDL_CreateSemaphore(0);
        if (lane->wake) lane->thread = SDL_CreateThread(run_jobs, "Blood stream", lane);
        if (!lane->thread) {
            roina_live_cancel();
            return 0;
        }
    }
    stream.revision = revision;
    stream.active = active;
    stream.count = count;
    stream.words = n;
    memcpy(stream.snapshot, data, n * sizeof(int32_t));
    for (int i = 0; i < active; ++i) {
        stream.workers[i].done = 0;
        if (SDL_SemPost(stream.workers[i].wake) != 0) {
            roina_live_cancel();
            return 0;
        }
    }
    return 1;
}

int32_t roina_live_poll(int32_t revision) {
    if (!stream.count) return 0;
    if (revision != stream.revision) stream.discard = 1;
    if (!finished()) return stream.discard ? 0 : -1;
    if (stream.discard) {
        clear_batch();
        return 0;
    }
    size_t words = 0;
    for (int i = 0; i < stream.count; ++i) {
        if (!stream.results[i].words) {
            clear_batch();
            return 0;
        }
        words += stream.results[i].words;
    }
    stream.ready = words;
    return 1;
}

int32_t roina_job_size(void) { return (int32_t)stream.ready; }

int32_t roina_job_read(float *data, size_t n) {
    if (!stream.ready) return 0;
    int ok = data && n == stream.ready;
    if (ok) {
        for (int i = 0; i < stream.count; ++i) {
            JobResult *part = &stream.results[i];
            memcpy(data, part->data, part->words * sizeof(float));
            data += part->words;
        }
    }
    clear_batch();
    return ok;
}
#else
int32_t roina_job_result(const float *data, size_t n) { (void)data; (void)n; return 0; }
int32_t roina_job_size(void) { return 0; }
int32_t roina_job_read(float *data, size_t n) { (void)data; (void)n; return 0; }
int32_t roina_stream_capacity(int32_t lanes) { (void)lanes; return 0; }
int32_t roina_stream_submit(int32_t revision, int32_t count, const int32_t *data,
                            size_t n, int32_t lanes) {
    (void)revision; (void)count; (void)data; (void)n; (void)lanes;
    return 0;
}
int32_t roina_live_poll(int32_t revision) { (void)revision; return 0; }
void roina_live_cancel(void) {}
#endif

// The sample owns the pixels. Only the latest plane lives on the device.
int32_t roina_pixels(int32_t w, int32_t h, const uint8_t *rgba, size_t n) {
    if (!host.context || !rgba || w <= 0 || h <= 0 || w > 4096 || h > 4096 ||
        n != (size_t)w * h * 4) return 0;
    double start = host.profile.active ? roina_now() : 0;
    if (!host.plane) pGenTextures(1, &host.plane);
    if (!host.plane) return 0;
    pActiveTexture(GL_TEXTURE2);
    pBindTexture(GL_TEXTURE_2D, host.plane);
    if (host.plane_w != w || host.plane_h != h) {
        pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        pTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba);
    } else {
        pTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, rgba);
    }
    pActiveTexture(GL_TEXTURE0);
    if (!gl_ok("RGBA upload")) return 0;
    host.plane_w = w;
    host.plane_h = h;
    if (host.profile.active) {
        host.profile.bytes += n;
        host.profile.upload_seconds += roina_now() - start;
    }
    return 1;
}
