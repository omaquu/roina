// Optional GL 3.3 depth target. Shader sources, light-space culling, mode,
// bias and the order of opaque draws all come from the Blood owner.
#define SHADOW_PROCS(X) \
    X(void, GetIntegerv, (GLenum, GLint *)) \
    X(void, Uniform2fv, (GLint, GLsizei, const GLfloat *)) \
    X(void, Uniform4fv, (GLint, GLsizei, const GLfloat *)) \
    X(void, GenFramebuffers, (GLsizei, GLuint *)) \
    X(void, DeleteFramebuffers, (GLsizei, const GLuint *)) \
    X(void, BindFramebuffer, (GLenum, GLuint)) \
    X(void, FramebufferTexture2D, (GLenum, GLenum, GLenum, GLuint, GLint)) \
    X(GLenum, CheckFramebufferStatus, (GLenum)) \
    X(void, DrawBuffer, (GLenum)) \
    X(void, ReadBuffer, (GLenum)) \
    X(void, DeleteProgram, (GLuint))
SHADOW_PROCS(DECLARE)

static struct {
    GLuint texture, fbo, program;
    GLint edge, scene, depth_clip, model, scene_clip, options, coats;
} shadow;

static void shadow_close(void) {
    if (shadow.texture) pDeleteTextures(1, &shadow.texture);
    if (shadow.fbo) pDeleteFramebuffers(1, &shadow.fbo);
    if (shadow.program) pDeleteProgram(shadow.program);
    memset(&shadow, 0, sizeof shadow);
}

int32_t roina_shadow_open(int32_t edge, const uint8_t *vs, size_t nv, const uint8_t *fs, size_t nf) {
    if (!host.context || shadow.program || edge < 128 || edge > 2048) return 0;
#define LOAD_SHADOW(type, name, args) \
    p##name = (type (APIENTRY *) args) SDL_GL_GetProcAddress("gl" #name); \
    if (!p##name) return 0;
    SHADOW_PROCS(LOAD_SHADOW)
#undef LOAD_SHADOW
    pGetIntegerv(GL_CURRENT_PROGRAM, &shadow.scene);
    GLuint vertex = compile(GL_VERTEX_SHADER, vs, nv);
    if (!vertex) return 0;
    GLuint fragment = compile(GL_FRAGMENT_SHADER, fs, nf);
    if (!fragment) { pDeleteShader(vertex); return 0; }
    shadow.program = pCreateProgram();
    pAttachShader(shadow.program, vertex);
    pAttachShader(shadow.program, fragment);
    pLinkProgram(shadow.program);
    pDeleteShader(vertex);
    pDeleteShader(fragment);
    GLint ok = 0;
    pGetProgramiv(shadow.program, GL_LINK_STATUS, &ok);
    if (!ok) {
        char log[4096] = {0};
        pGetProgramInfoLog(shadow.program, sizeof log, NULL, log);
        fprintf(stderr, "Shadow shader link: %s\n", log);
        goto fail;
    }
    shadow.depth_clip = pGetUniformLocation(shadow.program, "sunClip");
    shadow.model = pGetUniformLocation(shadow.program, "model");
    shadow.scene_clip = pGetUniformLocation(shadow.scene, "sunClip");
    shadow.options = pGetUniformLocation(shadow.scene, "shadow");
    shadow.coats = pGetUniformLocation(shadow.scene, "coats[0]");
    GLint unit = pGetUniformLocation(shadow.scene, "sunDepth");
    if (shadow.depth_clip < 0 || shadow.model < 0 || shadow.scene_clip < 0 ||
        shadow.options < 0 || shadow.coats < 0 || unit < 0) goto fail;
    pUniform1i(unit, 3);
    shadow.edge = edge;
    pGenTextures(1, &shadow.texture);
    pActiveTexture(GL_TEXTURE3);
    pBindTexture(GL_TEXTURE_2D, shadow.texture);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    pTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    pTexImage2D(GL_TEXTURE_2D, 0, GL_DEPTH_COMPONENT24, edge, edge, 0, GL_DEPTH_COMPONENT, GL_UNSIGNED_INT, NULL);
    pActiveTexture(GL_TEXTURE0);
    pGenFramebuffers(1, &shadow.fbo);
    if (!shadow.fbo || !shadow.texture) goto fail;
    pBindFramebuffer(GL_FRAMEBUFFER, shadow.fbo);
    pFramebufferTexture2D(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_TEXTURE_2D, shadow.texture, 0);
    pDrawBuffer(GL_NONE);
    pReadBuffer(GL_NONE);
    GLenum status = pCheckFramebufferStatus(GL_FRAMEBUFFER);
    pBindFramebuffer(GL_FRAMEBUFFER, 0);
    if (status != GL_FRAMEBUFFER_COMPLETE || !gl_ok("shadow map setup")) goto fail;
    return 1;
fail:
    shadow_close();
    return 0;
}

int32_t roina_shadow_pass(const float *params, size_t n, const int32_t *ids, size_t count,
                          const float *models, size_t words) {
    if (!host.context || !shadow.program || !params || n != 32 || count > MESH_LIMIT ||
        words != 16*count || (count && (!ids || !models))) return 0;
    for (size_t i = 0; i < count; ++i)
        if (ids[i] < 0 || ids[i] >= MESH_LIMIT || !host.mesh[ids[i]].count) return 0;
    if (host.profile.active) start_timer(&host.profile);
    if (params[16] != 2.0f) {
        pBindFramebuffer(GL_FRAMEBUFFER, shadow.fbo);
        pViewport(0, 0, shadow.edge, shadow.edge);
        pClear(GL_DEPTH_BUFFER_BIT);
        pUseProgram(shadow.program);
        pUniformMatrix4fv(shadow.depth_clip, 1, GL_FALSE, params);
        for (size_t i = 0; i < count; ++i) {
            pUniformMatrix4fv(shadow.model, 1, GL_FALSE, models+16*i);
            draw_geometry(ids[i]);
        }
        if (host.profile.active) host.profile.draws += count;
        // roina_begin sets the drawable viewport before any scene draws.
        pBindFramebuffer(GL_FRAMEBUFFER, 0);
        pUseProgram(shadow.scene);
    }
    pUniformMatrix4fv(shadow.scene_clip, 1, GL_FALSE, params);
    pUniform4fv(shadow.options, 1, params+16);
    pUniform2fv(shadow.coats, 6, params+20);
    return 1;
}
