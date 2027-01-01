// Device-only tests. A gate holds real worker threads inside a stand-in for
// the Blood callback while the owner polls, supersedes or cancels a batch.
#define ROINA_STREAM_WORKERS 1
#include "../native/platform/host.c"
#include <assert.h>

static SDL_sem *entered, *resume;
static SDL_threadID threads[WORKER_LIMIT];

int32_t roina_stream_job(int32_t id, const int32_t *data, size_t n) {
    assert(n == 2 && id >= 0 && id < WORKER_LIMIT);
    threads[id] = SDL_ThreadID();
    if (data[1] == 1) {
        SDL_SemPost(entered);
        assert(SDL_SemWaitTimeout(resume, 5000) == 0);
    }
    if (data[1] == 2) {
        while (!stream.stop) SDL_Delay(1);
    }
    float result[] = { (float)data[0] + id, 42, 43 };
    if (data[1] == 3 && id == 1) return roina_job_result(result, RESULT_WORDS + 1);
    if (data[1] == 4 && id == 1) return 1; // Missing payload.
    assert(roina_job_result(result, (size_t)id + 1));
    if (data[1] == 5 && id == 1) return 0; // Failure after a partial result.
    return 1;
}

static int poll(int32_t revision) {
    for (int i = 0; i < 5000; ++i) {
        int status = roina_live_poll(revision);
        if (status >= 0) return status;
        SDL_Delay(1);
    }
    assert(0 && "worker timeout");
    return 0;
}

static int deletes;
static void APIENTRY deleted(GLsizei n, const GLuint *value) {
    assert(n == 1 && (*value == 31 || *value == 62));
    ++deletes;
}

int main(void) {
    SDL_SetMainReady();
    assert(SDL_Init(SDL_INIT_TIMER) == 0);
    entered = SDL_CreateSemaphore(0);
    resume = SDL_CreateSemaphore(0);
    assert(entered && resume);
    int32_t data[] = { 7, 1 };
    float output[6] = {0};
    assert(!roina_stream_submit(0, 3, data, 2, 4));
    assert(!roina_stream_submit(1, 0, data, 2, 4));
    assert(!roina_stream_submit(1, WORKER_LIMIT + 1, data, 2, 4));
    assert(!roina_stream_submit(1, 3, data, 2, 1));
    assert(!roina_stream_submit(1, 3, NULL, 2, 4));
    assert(!roina_stream_submit(1, 3, data, SNAPSHOT_WORDS + 1, 4));
    assert(!roina_job_result(output, 6));
    assert(!roina_job_read(output, 6));
    assert(!roina_live_poll(1));
    assert(roina_stream_submit(1, 3, data, 2, 4) == 1);
    data[0] = 77;
    for (int i = 0; i < 3; ++i) assert(!SDL_SemWaitTimeout(entered, 5000));
    for (int i = 0; i < 3; ++i) {
        assert(threads[i] != SDL_ThreadID() && threads[i] != threads[(i + 1) % 3]);
    }
    assert(roina_live_poll(1) == -1 && !roina_job_size());
    assert(roina_stream_submit(2, 3, data, 2, 4) == -1);
    for (int i = 0; i < 3; ++i) SDL_SemPost(resume);
    assert(poll(1) == 1 && roina_job_size() == 6);
    assert(roina_job_read(output, 6));
    const float expected[] = {7, 8, 42, 9, 42, 43};
    assert(memcmp(expected, output, sizeof output) == 0);
    assert(!roina_job_size() && !roina_job_read(output, 6));

    SDL_threadID first = threads[0];
    data[1] = 0;
    assert(roina_stream_submit(2, 3, data, 2, 2) == 1);
    assert(poll(2) == 1 && roina_job_read(output, 6));
    assert(output[0] == 77 && output[1] == 78 && output[3] == 79);
    for (int i = 0; i < 3; ++i) assert(threads[i] == first);
    assert(roina_stream_submit(3, 3, data, 2, 4) == 1 && poll(3) == 1);
    assert(!roina_job_read(output, 5) && !roina_job_size());

    data[1] = 1;
    assert(roina_stream_submit(4, 1, data, 2, 2) == 1);
    assert(!SDL_SemWaitTimeout(entered, 5000));
    assert(!roina_live_poll(5)); // Stale while the worker is still busy.
    assert(roina_stream_submit(5, 1, data, 2, 2) == -1);
    SDL_SemPost(resume);
    for (int i = 0; i < 5000 && !finished(); ++i) SDL_Delay(1);
    assert(finished() && !roina_job_size());
    data[1] = 0;
    assert(roina_stream_submit(5, 1, data, 2, 2) == 1 && poll(5) == 1);
    assert(!roina_live_poll(6) && !roina_job_size()); // Stale after completion.
    for (int i = 3; i <= 5; ++i) {
        data[1] = i;
        assert(roina_stream_submit(i + 3, 3, data, 2, 4) == 1);
        assert(!poll(i + 3) && !roina_job_size());
    }
    data[1] = 2;
    for (int i = 0; i < 10; ++i) {
        assert(roina_stream_submit(1, 3, data, 2, 4) == 1);
        SDL_Delay(1);
        roina_live_cancel();
        assert(!stream.active && !stream.workers[0].thread && !roina_job_size());
    }
    roina_live_cancel();

    // Exercise owner-side mesh release without opening a display.
    host.context = &deletes;
    host.mesh[3].vao = 31;
    host.mesh[3].vbo = 62;
    host.mesh[3].count = 6;
    pDeleteVertexArrays = pDeleteBuffers = deleted;
    roina_mesh_release(-1);
    roina_mesh_release(MESH_LIMIT);
    roina_mesh_release(3);
    roina_mesh_release(3);
    assert(deletes == 2 && !host.mesh[3].vao && !host.mesh[3].vbo && !host.mesh[3].count);
    host.context = NULL;

    SDL_DestroySemaphore(entered);
    SDL_DestroySemaphore(resume);
    assert(roina_stream_submit(1, 3, data, 2, 4) == 1);
    roina_close();
    assert(!stream.count && !stream.workers[0].thread);
    puts("Native streaming workers, ordered copies, cancellation and mesh release passed");
    return 0;
}
