// Exercise the same SDL2 and GL adapter used by packaged games.
// Run in a software GL 3.3 context with xvfb-run or SDL_VIDEODRIVER=offscreen.
#define ROINA_GEO 1
#include "../native/platform/host.c"
#include "../native/platform/tree.h"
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

// Only this fixture waits for GPU readback. A recycled page must not
// overwrite its neighbour or the static prefix, regardless of arrival order.
static void page_readback(const float *triangle) {
    enum { PAGE = GEO_BYTES / 2, CAP = 3 + 2 * PAGE };
    uint16_t a[PAGE], b[PAGE], actual[CAP];
    uint8_t ready[10];
    PFNGLGETBUFFERSUBDATAPROC read_buffer =
        (PFNGLGETBUFFERSUBDATAPROC)SDL_GL_GetProcAddress("glGetBufferSubData");
    assert(read_buffer);
    for (int i = 0; i < PAGE; ++i) {
        a[i] = i % 3;
        b[i] = 2 - i % 3;
    }
    assert(roina_vertex_bank(triangle, 30, CAP));
    assert(roina_indexed(1, a, 3));
    assert(roina_index_page(6, PAGE, a, PAGE));
    assert(roina_index_page(2, 0, b, PAGE));
    assert(!roina_indexed(10, a, 3));
    assert(!roina_index_page(1, 0, b, PAGE));
    assert(!roina_index_page(2, 1, b, PAGE));
    assert(!roina_index_page(10, 2 * PAGE, a, PAGE));
    assert(!roina_index_page(2, 0, b, PAGE - 3));
    a[PAGE - 1] = UINT16_MAX;
    assert(!roina_index_page(6, PAGE, a, PAGE));
    roina_mesh_flags(ready, sizeof ready);
    for (int i = 1; i < 10; ++i) assert(ready[i] == (i < 6));
    a[PAGE - 1] = 0;
    assert(roina_index_page(6, PAGE, a, PAGE));
    read_buffer(GL_ELEMENT_ARRAY_BUFFER, 0, sizeof actual, actual);
    assert(gl_ok("index page readback"));
    assert(!memcmp(actual, a, 3 * sizeof *a));
    assert(!memcmp(actual + 3, b, sizeof b));
    assert(!memcmp(actual + 3 + PAGE, a, sizeof a));
    for (int i = 2; i < 10; ++i) {
        assert(host.mesh[i].count == PAGE / 4);
        assert(host.mesh[i].offset == (3u + (i - 2u) * (PAGE / 4)) * 2);
    }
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

// Fail between the vertex and index writes of a real GL transfer. Only
// descriptors in the partially replaced slot must be invalidated.
static PFNGLBUFFERSUBDATAPROC real_upload;
static void APIENTRY drop_indices(GLenum dest, GLintptr offset, GLsizeiptr size, const void *data) {
    if (dest == GL_ELEMENT_ARRAY_BUFFER) pBindBuffer(GL_NONE, 0);
    else real_upload(dest, offset, size, data);
}

static void check_tree_slots(void) {
    open_scene();
    float positions[60] = {0};
    uint16_t pinned[] = {0,1,2};
    int limits[] = {3,3,15,4,27,6};
    int counts[] = {3,3,3,3};
    uint16_t payload[] = {0,1,2,0,1,2,0,1,2,0,1,3};
    assert(!roina_tree_bank(8,1,positions,30,limits,5));
    assert(!roina_tree_bank(8,1,positions,40,limits,6));
    assert(roina_tree_bank(8,1,positions,30,limits,6));
    assert(!roina_tree_page(0,counts,4,payload,12,positions,10));
    assert(roina_indexed(8,pinned,3));
    assert(roina_tree_page(0,counts,4,payload,12,positions,10));
    assert(!roina_tree_page(-1,counts,4,payload,12,positions,10));
    assert(!roina_tree_page(2,counts,4,payload,12,positions,10));
    assert(!roina_tree_page(1,counts,4,payload,12,positions,10));
    assert(!roina_tree_page(0,counts,4,payload,12,positions,20));
    assert(!roina_tree_page(0,counts,4,payload,12,NULL,0));
    payload[11] = 5;
    assert(!roina_tree_page(1,counts,4,payload,12,positions,10));
    assert(roina_tree_page(1,counts,4,payload,12,positions,20));
    assert(!roina_tree_page(1,counts,4,payload,12,positions,30));
    payload[11] = 2;
    assert(roina_tree_page(1,counts,4,payload,12,NULL,0));
    real_upload = pBufferSubData;
    pBufferSubData = drop_indices;
    payload[11] = 4;
    positions[0] = 2.0f;
    assert(!roina_tree_page(1,counts,4,payload,12,positions,10));
    pBufferSubData = real_upload;
    for (int i=8;i<17;i++) assert(host.mesh[i].count == (i<13?3:0));
    assert(roina_tree_page(1,counts,4,payload,12,positions,10));
    tree_close();
    roina_close();
    puts("invalid slot and partial failure handling verified");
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
    page_readback(triangle);
    roina_close();
    check_tree_slots();
    return 0;
}
