// Facets-only byte transport and variable-sized index ranges. The SDL
// reader owns its scratch buffer. Only the owner accesses Blood and GL.
enum { TREE_MAX = 24576 };
static struct {
    SDL_Thread *thread;
    SDL_mutex *lock;
    SDL_cond *wake;
    uint64_t generation;
    int quit, ticket, offset, count, status;
    uint8_t bytes[TREE_MAX];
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
    uint8_t data[TREE_MAX];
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
    if (ticket < 1 || offset < 0 || count < 1 || count > TREE_MAX || offset > 196608 - count) return 0;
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

// Fixed slot offset after the immutable roots. Sibling lengths may vary
// between transfers. Validate every range before issuing one GL update.
int32_t roina_tree_page(int32_t first, int32_t offset, const int32_t *counts, size_t words,
                        const uint16_t *data, size_t n) {
    if (!host.context || !host.vertices || first < 0 || first > MESH_LIMIT - 4 ||
        offset < 0 || offset % 3 || !counts || words != 4 || n > TREE_MAX / 2) return 0;
    size_t start = host.used + (size_t)offset, total = 0;
    for (int i = 0; i < 4; ++i) {
        if (counts[i] <= 0 || counts[i] % 3 || counts[i] > 3072) return 0;
        total += (size_t)counts[i];
        int id = first+i;
        if (host.mesh[id].vao && (!host.mesh[id].indexed || host.mesh[id].offset < host.used*2 ||
            (!i && host.mesh[id].offset != start*2))) return 0;
    }
    if (total != n || !upload_indices(start, data, n)) return 0;
    host.paged = 1;
    for (int i = 0; i < 4; ++i) {
        index_range(first+i, start, (size_t)counts[i]);
        start += (size_t)counts[i];
    }
    return 1;
}
