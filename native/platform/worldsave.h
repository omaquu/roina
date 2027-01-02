// Pass at most two option bytes to Blood for validation.
int32_t roina_world_slot(uint8_t *value, size_t capacity) {
    const char *selected = SDL_getenv("ROINA_WORLD_SLOT");
    if (!selected) return -1;
    size_t n = strlen(selected);
    if (!value || n > capacity || n > 2) return -2;
    memcpy(value, selected, n);
    return (int32_t)n;
}

int32_t roina_world_root(uint8_t *path, size_t capacity) {
    char *root = SDL_GetPrefPath("Roina", "Worlds");
    if (!root) return 0;
    size_t n = strlen(root);
    if (!path || n > capacity || n > INT32_MAX) n = 0;
    if (n) memcpy(path, root, n);
    SDL_free(root);
    return (int32_t)n;
}
