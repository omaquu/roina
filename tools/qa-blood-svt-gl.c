// Temporary Linux test package only. Use SDL's GL loader, shader compiler
// and teardown from the desktop host without adding a game or runtime path.
#define GL_GLEXT_PROTOTYPES 1
#include "host.c"

extern int32_t roina_svt_shader(int32_t, uint8_t *, size_t);
extern int32_t roina_svt_resolve(const uint8_t *, size_t, uint32_t *, size_t, uint8_t *, size_t);

#define CHECK(expr) do { if (!(expr)) { fprintf(stderr, "SVT failed at %d: %s (%s)\n", \
    __LINE__, #expr, SDL_GetError()); return 0; } } while (0)
#define EXTRA(X) X(Disable) X(ActiveTexture) X(GenTextures) X(BindTexture) X(TexImage2D) \
    X(TexParameteri) X(GenFramebuffers) X(BindFramebuffer) X(FramebufferTexture2D) \
    X(CheckFramebufferStatus) X(Uniform1i) X(Uniform1f) X(Uniform2f) X(Uniform2i)
#define POINTER(f) static __typeof__(&gl##f) p##f;
EXTRA(POINTER)

static GLuint programs[2], targets[2];

static GLuint texture(int unit, int format, int w, int h, const void *data) {
    GLuint name;
    pActiveTexture(GL_TEXTURE0 + unit);
    pGenTextures(1, &name);
    pBindTexture(GL_TEXTURE_2D, name);
    GLenum channels = format == GL_R32UI ? GL_RED_INTEGER :
                      format == GL_RGBA8UI ? GL_RGBA_INTEGER : GL_RGBA;
    pTexImage2D(GL_TEXTURE_2D, 0, format, w, h, 0, channels,
                format == GL_R32UI ? GL_UNSIGNED_INT : GL_UNSIGNED_BYTE, data);
    int filter = unit == 1 ? GL_LINEAR : GL_NEAREST;
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, filter);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, filter);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    return name;
}

static int setup(void) {
    SDL_SetMainReady();
    CHECK(SDL_Init(SDL_INIT_VIDEO) == 0);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
    host.window = SDL_CreateWindow("SVT", 0, 0, 64, 64, SDL_WINDOW_OPENGL | SDL_WINDOW_HIDDEN);
    CHECK(host.window);
    host.context = SDL_GL_CreateContext(host.window);
    CHECK(host.context && load_gl());
#define RESOLVE(f) p##f = SDL_GL_GetProcAddress("gl" #f); CHECK(p##f);
    EXTRA(RESOLVE)
    fprintf(stderr, "SVT OpenGL %s, %s\n", pGetString(GL_VERSION), pGetString(GL_RENDERER));
    pDisable(GL_DITHER);
    pViewport(0, 0, 1, 1);
    GLuint vao;
    pGenVertexArrays(1, &vao);
    pBindVertexArray(vao);
    const uint8_t source[] = "#version 330 core\n"
        "uniform vec2 center; out vec2 vUV; void main(){"
        "vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);"
        "vUV = center + p / vec2(512., 256.); gl_Position = vec4(p, 0., 1.); }";
    GLuint vertex = compile(GL_VERTEX_SHADER, source, sizeof source - 1);
    CHECK(vertex);
    pGenFramebuffers(2, targets);
    for (int pass = 0; pass < 2; ++pass) {
        uint8_t code[16384];
        int n = roina_svt_shader(2 + pass, code, sizeof code);
        CHECK(n > 0 && (size_t)n <= sizeof code);
        GLuint fragment = compile(GL_FRAGMENT_SHADER, code, n);
        CHECK(fragment);
        GLuint program = programs[pass] = pCreateProgram();
        pAttachShader(program, vertex);
        pAttachShader(program, fragment);
        pLinkProgram(program);
        GLint ok;
        pGetProgramiv(program, GL_LINK_STATUS, &ok);
        CHECK(ok);
        pBindFramebuffer(GL_FRAMEBUFFER, targets[pass]);
        GLuint output = texture(2, pass ? GL_RGBA8 : GL_RGBA8UI, 1, 1, NULL);
        pFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, output, 0);
        CHECK(pCheckFramebufferStatus(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE);
    }
    return gl_ok("SVT setup");
}

// Kind zero reads integer requests. Kind one reads normalized atlas colours.
static int pixel(int pass, float u, float v, float lod, int w, int h, uint8_t *out) {
    GLuint program = programs[pass];
    pUseProgram(program);
    pBindFramebuffer(GL_FRAMEBUFFER, targets[pass]);
    pUniform2f(pGetUniformLocation(program, "center"), u, v);
    pUniform2i(pGetUniformLocation(program, "uPages"), w, h);
    pUniform1i(pGetUniformLocation(program, "uTile"), 128);
    pUniform1f(pGetUniformLocation(program, "uLod"), lod);
    if (pass) {
        pUniform1i(pGetUniformLocation(program, "uTable"), 0);
        pUniform1i(pGetUniformLocation(program, "uAtlas"), 1);
        pUniform1i(pGetUniformLocation(program, "uBorder"), 2);
    }
    pDrawArrays(GL_TRIANGLES, 0, 3);
    pReadPixels(0, 0, 1, 1, pass ? GL_RGBA : GL_RGBA_INTEGER, GL_UNSIGNED_BYTE, out);
    return gl_ok("SVT readback");
}

static int verify(void) {
    const float samples[][3] = {
        {.125f,.25f,0}, {.375f,.25f,0}, {.125f,.25f,-1}, {.125f,.25f,2},
        {.25f,.25f,0}, {.125f,.25f,.5f}, {.125f,.75f,0}, {.75f,.25f,0}
    };
    const uint8_t expected[16] = {0,0,0,0, 1,0,0,0, 8,0,0,1, 10,0,0,2};
    uint8_t requests[16], out[4];
    for (int i = 0; i < 4; ++i)
        CHECK(pixel(0, samples[i][0], samples[i][1], samples[i][2], 4, 2, requests+4*i));
    CHECK(!memcmp(requests, expected, 16));
    CHECK(pixel(0,.95f,.9f,1,5,3,out) && !memcmp(out, (uint8_t[]){20,0,0,1}, 4));
    CHECK(pixel(0,.95f,.9f,10,5,3,out) && !memcmp(out, (uint8_t[]){23,0,0,3}, 4));
    CHECK(pixel(0,.9999f,.9999f,0,1024,1024,out) && !memcmp(out, (uint8_t[]){255,255,15,0}, 4));
    CHECK(pixel(0,1,.5f,0,4,2,out) && !memcmp(out, (uint8_t[]){255,255,255,255}, 4));

    uint32_t table[12] = {0}, seen = 0;
    pUseProgram(programs[0]);
    pUniform1i(pGetUniformLocation(programs[0], "uCoarser"), 1);
    CHECK(pixel(0,.125f,.25f,.5f,4,2,out) && !memcmp(out, (uint8_t[]){8,0,0,1}, 4));
    static uint8_t tiles[4*132*132*4];
    CHECK(roina_svt_resolve(requests, 16, table, 11, tiles, sizeof tiles) == 11);
    static uint8_t atlas[264][264][4];
    for (int i = 0; i < 4; ++i) {
        int id = requests[4*i];
        CHECK(table[id] > 0 && table[id] <= 4);
        int slot = (int)table[id] - 1;
        seen |= 1u << slot;
        for (int y = 0; y < 132; ++y)
            memcpy(atlas[132*(slot/2)+y][132*(slot%2)], tiles+(132*slot+y)*132*4, 132*4);
    }
    CHECK(seen == 15);
    texture(0, GL_R32UI, 4, 3, table);
    texture(1, GL_RGBA8, 264, 264, atlas);
    const uint8_t rgb[][3] = {
        {255,0,0}, {0,255,0}, {0,0,255}, {255,255,255},
        {128,128,0}, {128,0,128}, {0,0,255}, {255,255,255}
    };
    for (int i = 0; i < 8; ++i) {
        CHECK(pixel(1, samples[i][0], samples[i][1], samples[i][2], 4, 2, out));
        CHECK(out[3] == 255);
        for (int k = 0; k < 3; ++k) CHECK(abs(out[k] - rgb[i][k]) <= 1);
    }
    texture(0, GL_R32UI, 4, 3, (uint32_t[12]){0});
    CHECK(pixel(1,.125f,.25f,0,4,2,out) && !memcmp(out, (uint8_t[4]){0}, 4));
    puts("Desktop SVT feedback, Blood mapping, gutters, mip blend and fallback passed");
    return 1;
}

int32_t roina_check_svt(void) {
    int ok = setup() && verify();
    roina_close();
    return ok;
}
