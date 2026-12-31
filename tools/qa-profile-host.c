// Exercise the same SDL2 and GL adapter used by packaged games.
// Run in a software GL 3.3 context with xvfb-run or SDL_VIDEODRIVER=offscreen.
#include "../native/platform/host.c"
#include <assert.h>

static void open_scene(void) {
    const uint8_t vertex[] =
        "#version 330 core\n"
        "layout(location=0) in vec3 p; uniform mat4 model;"
        "layout(std140) uniform Frame { vec4 offset; };"
        "void main(){ gl_Position=model*vec4(p,1)+offset; }";
    const uint8_t fragment[] =
        "#version 330 core\n"
        "out vec4 color; void main(){ color=vec4(0.1,0.5,0.4,1); }";
    assert(roina_open(64, 64, vertex, sizeof vertex-1, fragment, sizeof fragment-1));
}

static void render(int id, double *out) {
    const float frame[48] = {0};
    const float model[16] = {1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1};
    roina_profile_begin(id);
    roina_begin(frame, 48);
    roina_draw(0, model, 16);
    roina_draw(1, model, 16); // No mesh in this slot.
    roina_present();
    roina_profile_end(out, 11);
    assert(out[0] == 0 && out[1] == 0 && out[2] == 1 && gl_ok("frame"));
}

static int polls;

static void APIENTRY not_ready(GLuint query, GLenum field, GLint *out) {
    assert(query && field == GL_QUERY_RESULT_AVAILABLE);
    ++polls;
    *out = 0;
}

static void APIENTRY reject_read(GLuint query, GLenum field, GLuint64 *out) {
    (void)query; (void)field; (void)out;
    assert(0 && "attempted a blocking read");
}

int main(void) {
    const float triangle[30] = { [0]=-1, [1]=-1, [10]=1, [11]=-1, [21]=1 };
    double out[11] = { [10]=1 };
    open_scene();
    assert(roina_mesh(0, triangle, 30) && !host.profile.checked);
    roina_profile_begin(0);
    assert(!roina_mesh(0, triangle, 29));
    assert(roina_mesh(0, triangle, 30));
    assert(roina_mesh(0, triangle, 30));
    roina_profile_end(out, 11);
    assert(out[0] == 2*sizeof triangle && out[1] >= 0 && out[2] == 0);
    assert(out[3] == -1 && out[4] == -1);
    for (int i = 6; i < 11; ++i) assert(!out[i]);
    int available = out[5] == 1;
    int last = 0;
    for (int id = 1; id <= 24; ++id) {
        render(id, out);
        SDL_Delay(4); // Leave asynchronous drivers time to run on swap-free offscreen contexts.
        assert(out[5] == available);
        if (out[3] < 0) {
            assert(out[3] == -1 && out[4] == -1);
        } else {
            assert(available && out[4] > last && out[4] < id);
            last = (int)out[4];
        }
    }
    printf("GL timestamp support %d, last completed frame %d\n", available, last);
    if (available) {
        assert(last > 0);
        // Force a permanently late GPU. The ring must saturate without
        // allocating, polling in a loop or calling a blocking read.
        pGetQueryObjectiv = not_ready;
        pGetQueryObjectui64v = reject_read;
        for (int id = 25; id <= 40; ++id) {
            render(id, out);
            assert(out[3] == -1 && out[4] == -1);
        }
        assert(polls > 0 && polls <= 16 && host.profile.count == QUERY_SLOTS);
        roina_profile_begin(0);
        roina_profile_end(out, 11);
        assert(!host.profile.count && out[3] == -1 && out[4] == -1);
    }
    roina_close();
    assert(!host.profile.checked && !host.profile.count);

    open_scene();
    // Simulate a driver without a supported timestamp counter.
    host.profile.checked = 1;
    roina_profile_begin(0);
    assert(roina_mesh(0, triangle, 30));
    roina_profile_end(out, 11);
    render(1, out);
    assert(out[3] == -1 && out[4] == -1 && out[5] == 0);
    out[4] = 42;
    roina_profile_end(out, 4);
    assert(out[0] == 0 && out[1] == 0 && out[2] == 0 && out[3] == -1 && out[4] == 42);
    roina_profile_end(NULL, 0);
    roina_close();
    return 0;
}
