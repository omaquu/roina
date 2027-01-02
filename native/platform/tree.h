// Facets-only transport for joint index and vertex ranges. The SDL
// reader owns its scratch buffer. Only the owner accesses Blood and GL.
// One branch group contains up to 4096 triangles. Each triangle can
// contribute three u16 indices and three private 40-byte vertices.
enum { TREE_MAX = 4096*126, TREE_PACK_MAX = 2*16384*126 };
static struct {
    SDL_Thread *thread;
    SDL_mutex *lock;
    SDL_cond *wake;
    uint64_t generation;
    int quit, ticket, offset, count, status;
    uint8_t bytes[TREE_MAX], scratch[TREE_MAX];
} tree_io;

static int tree_read(int offset, int count, uint8_t *dst) {
    char *dir = SDL_GetBasePath();
    if (!dir) return -1;
    size_t size = strlen(dir) + sizeof "model.rtree";
    char *path = malloc(size);
    SDL_RWops *file = NULL;
    if (path) {
        SDL_snprintf(path, size, "%smodel.rtree", dir);
        file = SDL_RWFromFile(path, "rb");
        free(path);
    }
    SDL_free(dir);
    if (!file) return -1;
    int ok = SDL_RWseek(file, offset, RW_SEEK_SET) == offset &&
             SDL_RWread(file, dst, 1, (size_t)count) == (size_t)count;
    SDL_RWclose(file);
    return ok ? 1 : -1;
}

static int SDLCALL tree_reader(void *unused) {
    (void)unused;
    uint8_t *data = tree_io.scratch;
    SDL_LockMutex(tree_io.lock);
    for (;;) {
        while (!tree_io.quit && (!tree_io.ticket || tree_io.status))
            SDL_CondWait(tree_io.wake, tree_io.lock);
        if (tree_io.quit) break;
        uint64_t generation = tree_io.generation;
        int offset = tree_io.offset, count = tree_io.count;
        SDL_UnlockMutex(tree_io.lock);
        int status = tree_read(offset, count, data);
        SDL_LockMutex(tree_io.lock);
        // A reset may already have reused the same Blood ticket and range.
        if (generation == tree_io.generation) {
            if (status > 0) memcpy(tree_io.bytes, data, (size_t)count);
            tree_io.status = status;
        }
    }
    SDL_UnlockMutex(tree_io.lock);
    return 0;
}

static void tree_close(void) {
    if (tree_io.thread) {
        SDL_LockMutex(tree_io.lock);
        tree_io.quit = 1;
        SDL_CondSignal(tree_io.wake);
        SDL_UnlockMutex(tree_io.lock);
        SDL_WaitThread(tree_io.thread, NULL);
    }
    if (tree_io.wake) SDL_DestroyCond(tree_io.wake);
    if (tree_io.lock) SDL_DestroyMutex(tree_io.lock);
    memset(&tree_io, 0, sizeof tree_io);
}

void roina_tree_cancel(void) {
    if (tree_io.lock) SDL_LockMutex(tree_io.lock);
    ++tree_io.generation;
    tree_io.ticket = 0;
    if (tree_io.lock) SDL_UnlockMutex(tree_io.lock);
}

int32_t roina_tree_submit(int32_t ticket, int32_t offset, int32_t count, int32_t replay) {
    if (ticket < 1 || offset < 0 || count < 1 || count > TREE_MAX || offset > TREE_PACK_MAX - count) return 0;
    if (!replay && !tree_io.thread) {
        tree_io.lock = SDL_CreateMutex();
        tree_io.wake = SDL_CreateCond();
        if (tree_io.lock && tree_io.wake)
            tree_io.thread = SDL_CreateThread(tree_reader, "tree-read", NULL);
        if (!tree_io.thread) tree_close();
    }
    if (tree_io.lock) SDL_LockMutex(tree_io.lock);
    int ok = !tree_io.ticket;
    if (ok) {
        ++tree_io.generation;
        tree_io.ticket = ticket;
        tree_io.offset = offset;
        tree_io.count = count;
        tree_io.status = 0;
        // The deterministic tape and hosts without threads still deliver
        // through poll on the following frame.
        if (!replay && tree_io.thread) SDL_CondSignal(tree_io.wake);
        else tree_io.status = tree_read(offset, count, tree_io.bytes);
    }
    if (tree_io.lock) SDL_UnlockMutex(tree_io.lock);
    return ok;
}

int32_t roina_tree_poll(int32_t ticket, uint8_t *dst, size_t n) {
    if (tree_io.lock) SDL_LockMutex(tree_io.lock);
    int status = -1;
    if (dst && ticket > 0 && ticket == tree_io.ticket && n == (size_t)tree_io.count) {
        status = tree_io.status;
        if (status > 0) memcpy(dst, tree_io.bytes, n);
        if (status) tree_io.ticket = 0;
    }
    if (tree_io.lock) SDL_UnlockMutex(tree_io.lock);
    return status;
}

// The immutable prefix and slot boundaries are set once at device startup.
// Even a failed or out-of-order transfer cannot overwrite another slot.
static struct {
    int first, slots;
    int32_t limits[14];
} tree_bank;

int32_t roina_tree_bank(int32_t first, int32_t roots, const float *data, size_t n,
                        const int32_t *limits, size_t words) {
    if (!limits || words < 2 || words > 14 || words % 2 || roots < 1 || roots > 8 ||
        first < 0 || first > MESH_LIMIT - roots - 4*((int)words/2 - 1) ||
        limits[1] < 1 || limits[1] > 49152 || n != 10*(size_t)limits[1]) return 0;
    for (size_t i = 0; i < words; i += 2) {
        if (limits[i] <= 0 || limits[i] > 3*49152 || limits[i] % 3 ||
            limits[i+1] > UINT16_MAX ||
            (i && (limits[i] <= limits[i-2] || limits[i+1] < limits[i-1]))) return 0;
    }
    if (!create_vertex_bank(data, n, limits[words-2], (size_t)limits[words-1])) return 0;
    tree_bank.first = first+roots;
    tree_bank.slots = (int)words/2-1;
    memcpy(tree_bank.limits, limits, words*sizeof(*limits));
    return 1;
}

// Check both ranges before writing either one. Publish all four mesh
// descriptors together, and invalidate them on a partial device failure.
int32_t roina_tree_page(int32_t slot, const int32_t *counts, size_t words,
                        const uint16_t *data, size_t n, const float *vertices, size_t floats) {
    if (!host.context || !host.bank || !host.vertices || slot < 0 || slot >= tree_bank.slots ||
        !counts || words != 4 || !data || !n || n > 12288 || (!vertices && floats) || floats % 10 ||
        host.used != (size_t)tree_bank.limits[0]) return 0;
    const int32_t *limits = tree_bank.limits + 2*slot;
    int first = tree_bank.first+4*slot;
    size_t start = (size_t)limits[0], vertex = (size_t)limits[1], total = 0;
    if (n > (size_t)limits[2]-start || floats/10 > (size_t)limits[3]-vertex) return 0;
    for (int i = 0; i < 4; ++i) {
        if (counts[i] <= 0 || counts[i] % 3 || counts[i] > 3072) return 0;
        total += (size_t)counts[i];
        int id = first+i;
        if (host.mesh[id].vao && (!host.mesh[id].indexed || host.mesh[id].offset < host.used*2 ||
            (!i && host.mesh[id].offset != start*2))) return 0;
    }
    if (total != n) return 0;
    for (size_t i = 0; i < n; ++i) {
        size_t id = data[i];
        if (id >= (size_t)tree_bank.limits[1] && (id < vertex || id >= vertex+floats/10)) return 0;
    }
    if (floats) {
        double then = host.profile.active ? roina_now() : 0;
        pBindBuffer(GL_ARRAY_BUFFER, host.bank);
        pBufferSubData(GL_ARRAY_BUFFER, (GLintptr)(40*vertex), (GLsizeiptr)(floats*sizeof(float)), vertices);
        if (!gl_ok("tree vertex upload")) goto failed;
        if (host.profile.active) {
            host.profile.upload_seconds += roina_now() - then;
            host.profile.bytes += floats*sizeof(float);
        }
    }
    if (!upload_indices(start, data, n)) goto failed;
    host.paged = 1;
    for (int i = 0; i < 4; ++i) {
        index_range(first+i, start, (size_t)counts[i]);
        start += (size_t)counts[i];
    }
    return 1;
failed:
    for (int i = 0; i < 4; ++i) memset(&host.mesh[first+i], 0, sizeof host.mesh[0]);
    return 0;
}
