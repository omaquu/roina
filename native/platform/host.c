// One SDL2 window and one OpenGL 3.3 core context, owned by Blood's main thread.
// No borrowed slice survives a call. No GL import library or generated loader.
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
    X(void, BindBuffer, (GLenum, GLuint)) \
    X(void, BindBufferBase, (GLenum, GLuint, GLuint)) \
    X(void, BufferData, (GLenum, GLsizeiptr, const void *, GLenum)) \
    X(void, BufferSubData, (GLenum, GLintptr, GLsizeiptr, const void *)) \
    X(void, GenVertexArrays, (GLsizei, GLuint *)) \
    X(void, BindVertexArray, (GLuint)) \
    X(void, EnableVertexAttribArray, (GLuint)) \
    X(void, VertexAttribPointer, (GLuint, GLint, GLenum, GLboolean, GLsizei, const void *)) \
    X(void, DrawArrays, (GLenum, GLint, GLsizei))

#define DECLARE(result, name, args) static result (APIENTRY *p##name) args;
GL_PROCS(DECLARE)

static int load_gl(void) {
#define LOAD(result, name, args) \
    p##name = (result (APIENTRY *) args) SDL_GL_GetProcAddress("gl" #name); \
    if (!p##name) { fprintf(stderr, "Missing gl%s\n", #name); return 0; }
    GL_PROCS(LOAD)
#undef LOAD
    return 1;
}

enum { MESH_LIMIT = 256, FRAME_FLOATS = 48 };
static struct {
    SDL_Window *window;
    SDL_GLContext context;
    GLint model;
    struct { GLuint vao, vbo; GLsizei count; } mesh[MESH_LIMIT];
} host;

static int gl_ok(const char *operation) {
    GLenum error = pGetError();
    if (error == GL_NO_ERROR) return 1;
    fprintf(stderr, "OpenGL %s failed (0x%x)\n", operation, error);
    return 0;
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
        fprintf(stderr, "%s shader: %s\n", type == GL_VERTEX_SHADER ? "Vertex" : "Fragment", log);
        return 0;
    }
    return shader;
}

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
    GLuint ubo;
    pGenBuffers(1, &ubo);
    pBindBuffer(GL_UNIFORM_BUFFER, ubo);
    pBufferData(GL_UNIFORM_BUFFER, FRAME_FLOATS * sizeof(float), NULL, GL_DYNAMIC_DRAW);
    pBindBufferBase(GL_UNIFORM_BUFFER, 0, ubo);
    pEnable(GL_DEPTH_TEST);
    pDepthFunc(GL_LEQUAL);
    return gl_ok("pipeline");
}

void roina_close(void) {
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
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    SDL_GL_SetAttribute(SDL_GL_DEPTH_SIZE, 24);
    host.window = SDL_CreateWindow("Roina", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED,
        width, height, SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI);
    if (!host.window) goto fail;
    host.context = SDL_GL_CreateContext(host.window);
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

int32_t roina_mesh(int32_t id, const float *data, size_t n) {
    if (!host.context || id < 0 || id >= MESH_LIMIT || !data || !n || n % 30 ||
        n > PTRDIFF_MAX / sizeof(float) || n / 10 > INT_MAX) return 0;
    if (!host.mesh[id].vao) {
        pGenVertexArrays(1, &host.mesh[id].vao);
        pGenBuffers(1, &host.mesh[id].vbo);
    }
    pBindVertexArray(host.mesh[id].vao);
    pBindBuffer(GL_ARRAY_BUFFER, host.mesh[id].vbo);
    pBufferData(GL_ARRAY_BUFFER, (GLsizeiptr)(n * sizeof(float)), data, GL_STATIC_DRAW);
    for (GLuint i = 0; i < 3; i++) {
        pEnableVertexAttribArray(i);
        pVertexAttribPointer(i, i == 2 ? 4 : 3, GL_FLOAT, GL_FALSE,
            10 * sizeof(float), (const void *)(uintptr_t)(i * 3 * sizeof(float)));
    }
    host.mesh[id].count = gl_ok("upload") ? (GLsizei)(n / 10) : 0;
    return host.mesh[id].count > 0;
}

void roina_begin(const float *frame, size_t n) {
    if (!host.context || !frame || n != FRAME_FLOATS) return;
    int w, h;
    SDL_GL_GetDrawableSize(host.window, &w, &h);
    pViewport(0, 0, w, h);
    pBufferSubData(GL_UNIFORM_BUFFER, 0, FRAME_FLOATS * sizeof(float), frame);
    pClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
}

void roina_draw(int32_t id, const float *model, size_t n) {
    if (!host.context || id < 0 || id >= MESH_LIMIT || !host.mesh[id].count || !model || n != 16) return;
    pUniformMatrix4fv(host.model, 1, GL_FALSE, model);
    pBindVertexArray(host.mesh[id].vao);
    pDrawArrays(GL_TRIANGLES, 0, host.mesh[id].count);
}

void roina_present(void) {
    if (host.context) SDL_GL_SwapWindow(host.window);
}

double roina_now(void) {
    return (double)SDL_GetPerformanceCounter() / (double)SDL_GetPerformanceFrequency();
}

void roina_input(int32_t *keys, size_t n) {
    if (!keys || n < 10) return;
    keys[2] = 1;
    if (!host.window) return;
    int quit = 0, pause = 0, restart = 0, view = 0, w, h;
    SDL_Event e;
    while (SDL_PollEvent(&e)) {
        if (e.type == SDL_QUIT || (e.type == SDL_WINDOWEVENT && e.window.event == SDL_WINDOWEVENT_CLOSE))
            quit = 1;
        // A complete tap can fit between polls. Keep action presses for
        // this sample only, leaving continuous motion tied to held keys.
        if (e.type == SDL_KEYDOWN && !e.key.repeat) {
            switch (e.key.keysym.scancode) {
                case SDL_SCANCODE_ESCAPE: quit = 1; break;
                case SDL_SCANCODE_P:
                case SDL_SCANCODE_SPACE: pause = 1; break;
                case SDL_SCANCODE_R: restart = 1; break;
                case SDL_SCANCODE_C: view = 1; break;
                default: break;
            }
        }
        if (e.type == SDL_WINDOWEVENT && e.window.event == SDL_WINDOWEVENT_FOCUS_LOST)
            pause = restart = view = 0;
    }
    SDL_GL_GetDrawableSize(host.window, &w, &h);
    const Uint8 *k = SDL_GetKeyboardState(NULL);
    keys[0] = w;
    keys[1] = h;
    keys[2] = quit || k[SDL_SCANCODE_ESCAPE];
    keys[3] = k[SDL_SCANCODE_W] || k[SDL_SCANCODE_UP];
    keys[4] = k[SDL_SCANCODE_S] || k[SDL_SCANCODE_DOWN];
    keys[5] = k[SDL_SCANCODE_A] || k[SDL_SCANCODE_LEFT];
    keys[6] = k[SDL_SCANCODE_D] || k[SDL_SCANCODE_RIGHT];
    keys[7] = pause || k[SDL_SCANCODE_P] || k[SDL_SCANCODE_SPACE];
    keys[8] = restart || k[SDL_SCANCODE_R];
    keys[9] = view || k[SDL_SCANCODE_C];
}

void roina_title(const uint8_t *text, size_t n) {
    char value[1024];
    if (!host.window || !text || n >= sizeof value) return;
    memcpy(value, text, n);
    value[n] = 0;
    SDL_SetWindowTitle(host.window, value);
}

int32_t roina_capture(void) {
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
