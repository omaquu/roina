// Optional SDL / GL 3.3 transport. Blood owns page IDs, priorities, residency,
// upload budgets and revisions. The worker only reads immutable byte ranges.
#define VT_GL(X) \
    X(void, GetIntegerv, (GLenum, GLint *)) \
    X(GLboolean, IsEnabled, (GLenum)) \
    X(void, Disable, (GLenum)) \
    X(void, Uniform1i, (GLint, GLint)) \
    X(void, ActiveTexture, (GLenum)) \
    X(void, GenTextures, (GLsizei, GLuint *)) \
    X(void, DeleteTextures, (GLsizei, const GLuint *)) \
    X(void, BindTexture, (GLenum, GLuint)) \
    X(void, TexParameteri, (GLenum, GLenum, GLint)) \
    X(void, TexImage2D, (GLenum, GLint, GLint, GLsizei, GLsizei, GLint, GLenum, GLenum, const void *)) \
    X(void, TexSubImage2D, (GLenum, GLint, GLint, GLint, GLsizei, GLsizei, GLenum, GLenum, const void *)) \
    X(void, GenFramebuffers, (GLsizei, GLuint *)) \
    X(void, DeleteFramebuffers, (GLsizei, const GLuint *)) \
    X(void, BindFramebuffer, (GLenum, GLuint)) \
    X(GLenum, CheckFramebufferStatus, (GLenum)) \
    X(void, GenRenderbuffers, (GLsizei, GLuint *)) \
    X(void, DeleteRenderbuffers, (GLsizei, const GLuint *)) \
    X(void, BindRenderbuffer, (GLenum, GLuint)) \
    X(void, RenderbufferStorage, (GLenum, GLenum, GLsizei, GLsizei)) \
    X(void, FramebufferRenderbuffer, (GLenum, GLenum, GLenum, GLuint)) \
    X(void, ClearBufferfv, (GLenum, GLint, const GLfloat *)) \
    X(void, DeleteBuffers, (GLsizei, const GLuint *)) \
    X(void, GetBufferSubData, (GLenum, GLintptr, GLsizeiptr, void *)) \
    X(GLsync, FenceSync, (GLenum, GLbitfield)) \
    X(GLenum, ClientWaitSync, (GLsync, GLbitfield, GLuint64)) \
    X(void, DeleteSync, (GLsync))

#define VT_DECLARE(type, name, args) static type (APIENTRY *vt##name) args;
VT_GL(VT_DECLARE)
#undef VT_DECLARE

enum { VT_TEXTURE_JOBS = 4 };
#ifdef ROINA_GEO
enum { VT_JOBS = VT_TEXTURE_JOBS + 2 };
#else
enum { VT_JOBS = VT_TEXTURE_JOBS };
#endif
typedef struct {
    int32_t ticket, offset, count, status;
    uint8_t *bytes;
} VtRead;

static struct {
    int pages, side, columns, slots, width, height, tag;
    GLint feedback;
    GLuint textures[2], fbo, buffers[2], pbo;
    GLsync fence;
    SDL_Thread *reader;
    SDL_mutex *lock;
    SDL_cond *wake;
    int quit, queue[VT_JOBS], head, length;
    VtRead jobs[VT_JOBS];
} vt;

static SDL_RWops *vt_file(const char *name) {
    char *dir = SDL_GetBasePath();
    if (!dir) return NULL;
    size_t size = strlen(dir) + strlen(name) + 1;
    char *path = malloc(size);
    SDL_RWops *file = NULL;
    if (path) {
        SDL_snprintf(path, size, "%s%s", dir, name);
        file = SDL_RWFromFile(path, "rb");
        free(path);
    }
    SDL_free(dir);
    return file;
}

// A positive ticket reserves its buffer until the owner consumes the reply.
// Only the worker touches the files. The mutex is released across every read.
static int SDLCALL vt_reader(void *unused) {
    (void)unused;
    SDL_RWops *texture = vt_file("atlas.rsvt");
#ifdef ROINA_GEO
    SDL_RWops *geometry = vt_file("atlas.rgeo");
#endif
    SDL_LockMutex(vt.lock);
    for (;;) {
        while (!vt.quit && !vt.length) SDL_CondWait(vt.wake, vt.lock);
        if (vt.quit) break;
        int index = vt.queue[vt.head];
        VtRead *job = &vt.jobs[index];
        SDL_RWops *file = texture;
#ifdef ROINA_GEO
        if (index >= VT_TEXTURE_JOBS) file = geometry;
#endif
        vt.head = (vt.head + 1) % VT_JOBS;
        --vt.length;
        SDL_UnlockMutex(vt.lock);
        int ok = file && SDL_RWseek(file, job->offset, RW_SEEK_SET) == job->offset &&
                 SDL_RWread(file, job->bytes, 1, (size_t)job->count) == (size_t)job->count;
        SDL_LockMutex(vt.lock);
        job->status = ok ? 1 : -1;
    }
    SDL_UnlockMutex(vt.lock);
    if (texture) SDL_RWclose(texture);
#ifdef ROINA_GEO
    if (geometry) SDL_RWclose(geometry);
#endif
    return 0;
}

int32_t roina_vt_submit(int32_t index, int32_t ticket, int32_t offset, int32_t count) {
    if (!vt.reader || index < 0 || index >= VT_JOBS || ticket <= 0 ||
        offset < 0 || count < 1 || count > 4 * vt.side * vt.side ||
        (index >= VT_TEXTURE_JOBS && count != GEO_BYTES)) return 0;
    SDL_LockMutex(vt.lock);
    VtRead *job = &vt.jobs[index];
    int ok = !job->ticket && vt.length < VT_JOBS;
    if (ok) {
        job->ticket = ticket;
        job->offset = offset;
        job->count = count;
        job->status = 0;
        vt.queue[(vt.head + vt.length) % VT_JOBS] = index;
        ++vt.length;
        SDL_CondSignal(vt.wake);
    }
    SDL_UnlockMutex(vt.lock);
    return ok;
}

int32_t roina_vt_poll(int32_t index, int32_t ticket, uint8_t *dst, size_t n) {
    if (!vt.reader || index < 0 || index >= VT_JOBS || ticket <= 0 || !dst) return -1;
    SDL_LockMutex(vt.lock);
    VtRead *job = &vt.jobs[index];
    int state = -1;
    if (ticket == job->ticket && n == (size_t)job->count) {
        state = job->status;
        if (state > 0) memcpy(dst, job->bytes, n);
        if (state) job->ticket = 0;
    }
    SDL_UnlockMutex(vt.lock);
    return state;
}

static void vt_close(void) {
    if (vt.reader) {
        SDL_LockMutex(vt.lock);
        vt.quit = 1;
        SDL_CondSignal(vt.wake);
        SDL_UnlockMutex(vt.lock);
        SDL_WaitThread(vt.reader, NULL);
    }
    if (vt.wake) SDL_DestroyCond(vt.wake);
    if (vt.lock) SDL_DestroyMutex(vt.lock);
    for (int i = 0; i < VT_JOBS; ++i) free(vt.jobs[i].bytes);
    if (host.context && vt.side) {
        if (vt.fence) vtDeleteSync(vt.fence);
        vtDeleteBuffers(1, &vt.pbo);
        vtDeleteFramebuffers(1, &vt.fbo);
        vtDeleteRenderbuffers(2, vt.buffers);
        vtDeleteTextures(2, vt.textures);
    }
    memset(&vt, 0, sizeof vt);
}

static void vt_texture(int unit, int w, int h, int internal, GLenum format, GLenum type,
                       int filter, const void *pixels) {
    vtActiveTexture(GL_TEXTURE0 + unit);
    vtBindTexture(GL_TEXTURE_2D, vt.textures[unit]);
    vtTexImage2D(GL_TEXTURE_2D, 0, internal, w, h, 0, format, type, pixels);
    vtTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filter);
    vtTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filter);
    vtTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    vtTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
}

int32_t roina_vt_open(const int32_t *config, size_t n) {
    vt_close();
    // Reset drops stale page IDs but retains the bank and its static prefix.
    if (host.paged) {
        for (int id = host.page_base; id < MESH_LIMIT; ++id)
            if (host.mesh[id].indexed && host.mesh[id].offset >= 2 * host.used)
                memset(&host.mesh[id], 0, sizeof host.mesh[id]);
    }
    if (!host.context || !config || n != 6) return 0;
    int pages = config[0], side = config[1], cols = config[2], rows = config[3];
    int w = config[4], h = config[5];
    if (pages < 1 || pages > 16384 || side < 128 || side > 288 ||
        cols < 1 || cols > 4096 || rows < 1 || rows > 4096 || cols * rows > 4096 ||
        (int64_t)cols * rows * side * side * 4 > 268435456 ||
        w < 1 || w > 4096 || h < 1 || h > 4096 || w * h > 4194304) return 0;
#define VT_LOAD(type, name, args) \
    vt##name = (type (APIENTRY *)args) SDL_GL_GetProcAddress("gl" #name); \
    if (!vt##name) return 0;
    VT_GL(VT_LOAD)
#undef VT_LOAD
#undef VT_GL
    GLint program = 0, limit = 0, target_limit = 0;
    vtGetIntegerv(GL_CURRENT_PROGRAM, &program);
    vtGetIntegerv(GL_MAX_TEXTURE_SIZE, &limit);
    vtGetIntegerv(GL_MAX_RENDERBUFFER_SIZE, &target_limit);
    if (!program || pages > limit || side * cols > limit || side * rows > limit ||
        w > target_limit || h > target_limit) return 0;
    GLint table = pGetUniformLocation(program, "uTable");
    GLint atlas = pGetUniformLocation(program, "uAtlas");
    vt.feedback = pGetUniformLocation(program, "uFeedback");
    if (table < 0 || atlas < 0 || vt.feedback < 0) return 0;
    vt.pages = pages;
    vt.side = side;
    vt.columns = cols;
    vt.slots = cols * rows;
    vt.width = w;
    vt.height = h;
    vtUniform1i(table, 0);
    vtUniform1i(atlas, 1);
    vtUniform1i(vt.feedback, 0);
    GLuint *empty = calloc((size_t)pages, sizeof *empty);
    if (!empty) goto fail;
    vtGenTextures(2, vt.textures);
    vt_texture(0, pages, 1, GL_R32UI, GL_RED_INTEGER, GL_UNSIGNED_INT, GL_NEAREST, empty);
    free(empty);
    vt_texture(1, cols * side, rows * side, GL_RGBA8, GL_RGBA, GL_UNSIGNED_BYTE, GL_LINEAR, NULL);
    vtActiveTexture(GL_TEXTURE0);

    vtGenFramebuffers(1, &vt.fbo);
    vtBindFramebuffer(GL_FRAMEBUFFER, vt.fbo);
    vtGenRenderbuffers(2, vt.buffers);
    for (int i = 0; i < 2; ++i) {
        vtBindRenderbuffer(GL_RENDERBUFFER, vt.buffers[i]);
        vtRenderbufferStorage(GL_RENDERBUFFER, i ? GL_DEPTH_COMPONENT24 : GL_RGBA8, w, h);
        vtFramebufferRenderbuffer(GL_FRAMEBUFFER, i ? GL_DEPTH_ATTACHMENT : GL_COLOR_ATTACHMENT0,
                                  GL_RENDERBUFFER, vt.buffers[i]);
    }
    int complete = vtCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE;
    vtBindRenderbuffer(GL_RENDERBUFFER, 0);
    vtBindFramebuffer(GL_FRAMEBUFFER, 0);
    pGenBuffers(1, &vt.pbo);
    pBindBuffer(GL_PIXEL_PACK_BUFFER, vt.pbo);
    pBufferData(GL_PIXEL_PACK_BUFFER, w * h * 4, NULL, GL_STREAM_READ);
    pBindBuffer(GL_PIXEL_PACK_BUFFER, 0);
    if (!complete || !gl_ok("virtual texture setup")) goto fail;
    for (int i = 0; i < VT_JOBS; ++i) {
        vt.jobs[i].bytes = malloc(i < VT_TEXTURE_JOBS ? (size_t)side * side * 4 : GEO_BYTES);
        if (!vt.jobs[i].bytes) goto fail;
    }
    vt.lock = SDL_CreateMutex();
    vt.wake = SDL_CreateCond();
    if (!vt.lock || !vt.wake) goto fail;
    vt.reader = SDL_CreateThread(vt_reader, "atlas-read", NULL);
    if (vt.reader) return 1;
fail:
    vt_close();
    return 0;
}

int32_t roina_vt_patch(int32_t id, int32_t slot, int32_t old, const uint8_t *bytes, size_t n) {
    if (!vt.reader || id < 0 || id >= vt.pages || slot < 0 || slot >= vt.slots ||
        old < -1 || old >= vt.pages || !bytes || n != (size_t)vt.side * vt.side * 4) return 0;
    double start = host.profile.active ? roina_now() : 0;
    GLuint entry = 0;
    vtActiveTexture(GL_TEXTURE0);
    if (old >= 0)
        vtTexSubImage2D(GL_TEXTURE_2D, 0, old, 0, 1, 1, GL_RED_INTEGER, GL_UNSIGNED_INT, &entry);
    vtActiveTexture(GL_TEXTURE1);
    vtTexSubImage2D(GL_TEXTURE_2D, 0, slot % vt.columns * vt.side, slot / vt.columns * vt.side,
                    vt.side, vt.side, GL_RGBA, GL_UNSIGNED_BYTE, bytes);
    vtActiveTexture(GL_TEXTURE0);
    if (!gl_ok("virtual tile")) return 0;
    entry = (GLuint)slot + 1;
    vtTexSubImage2D(GL_TEXTURE_2D, 0, id, 0, 1, 1, GL_RED_INTEGER, GL_UNSIGNED_INT, &entry);
    if (host.profile.active) {
        host.profile.bytes += n + (old >= 0 ? 8 : 4);
        host.profile.upload_seconds += roina_now() - start;
    }
    return gl_ok("virtual mapping");
}

// Replay the submitted terrain mesh on a small depth-tested feedback surface.
// A busy PBO skips this request. A later frame polls the fence without waiting.
int32_t roina_vt_capture(const int32_t *meshes, size_t count, int32_t tag, const float *model, size_t n) {
    if (!vt.reader || !meshes || !count || count > MESH_LIMIT || tag <= 0 || !model || n != 16) return -1;
    for (size_t i = 0; i < count; ++i) {
        int mesh = meshes[i];
        if (mesh < 0 || mesh >= MESH_LIMIT || !host.mesh[mesh].count) return -1;
    }
    if (vt.fence) return 0;
    GLint viewport[4], vao, draw, read, pack;
    vtGetIntegerv(GL_VIEWPORT, viewport);
    vtGetIntegerv(GL_VERTEX_ARRAY_BINDING, &vao);
    vtGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &draw);
    vtGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, &read);
    vtGetIntegerv(GL_PIXEL_PACK_BUFFER_BINDING, &pack);
    GLboolean dither = vtIsEnabled(GL_DITHER);
    vtDisable(GL_DITHER);
    vtBindFramebuffer(GL_FRAMEBUFFER, vt.fbo);
    pViewport(0, 0, vt.width, vt.height);
    const GLfloat white[4] = {1, 1, 1, 1};
    vtClearBufferfv(GL_COLOR, 0, white);
    pClear(GL_DEPTH_BUFFER_BIT);
    vtUniform1i(vt.feedback, 1);
    pUniformMatrix4fv(host.model, 1, GL_FALSE, model);
    draw_group(meshes, count);
    pBindBuffer(GL_PIXEL_PACK_BUFFER, vt.pbo);
    pReadPixels(0, 0, vt.width, vt.height, GL_RGBA, GL_UNSIGNED_BYTE, NULL);
    vt.fence = vtFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
    vt.tag = tag;
    pBindBuffer(GL_PIXEL_PACK_BUFFER, pack);
    pBindVertexArray(vao);
    vtUniform1i(vt.feedback, 0);
    vtBindFramebuffer(GL_DRAW_FRAMEBUFFER, draw);
    vtBindFramebuffer(GL_READ_FRAMEBUFFER, read);
    if (dither) pEnable(GL_DITHER);
    pViewport(viewport[0], viewport[1], viewport[2], viewport[3]);
    return vt.fence && gl_ok("virtual feedback") ? 1 : -1;
}

int32_t roina_vt_feedback(uint8_t *bytes, size_t n) {
    if (!vt.reader || !bytes || n != (size_t)vt.width * vt.height * 4) return -1;
    if (!vt.fence) return 0;
    GLenum state = vtClientWaitSync(vt.fence, GL_SYNC_FLUSH_COMMANDS_BIT, 0);
    if (state == GL_TIMEOUT_EXPIRED) return 0;
    vtDeleteSync(vt.fence);
    vt.fence = NULL;
    if (state != GL_ALREADY_SIGNALED && state != GL_CONDITION_SATISFIED) return -1;
    GLint saved;
    vtGetIntegerv(GL_PIXEL_PACK_BUFFER_BINDING, &saved);
    pBindBuffer(GL_PIXEL_PACK_BUFFER, vt.pbo);
    vtGetBufferSubData(GL_PIXEL_PACK_BUFFER, 0, (GLsizeiptr)n, bytes);
    pBindBuffer(GL_PIXEL_PACK_BUFFER, saved);
    return gl_ok("virtual readback") ? vt.tag : -1;
}
