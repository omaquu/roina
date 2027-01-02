// SDL creates the per-user folder and supplies a UTF-8 path on both targets.
// Blood owns the filename, validation, bounded reads and atomic replacement.
int32_t roina_city_root(uint8_t *path, size_t capacity) {
    char *root = SDL_GetPrefPath("Roina", "City");
    if (!root) return 0;
    size_t n = strlen(root);
    if (!path || n > capacity || n > INT32_MAX) n = 0;
    if (n) memcpy(path, root, n);
    SDL_free(root);
    return (int32_t)n;
}
