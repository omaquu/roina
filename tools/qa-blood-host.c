// Linux CI, SDL 2.0.14+ and no physical controllers. No GL context needed.
// cc tools/qa-blood-host.c $(sdl2-config --cflags --libs) -o /tmp/qa-host
#include "../native/platform/host.c"
#include <assert.h>

static void tap(SDL_Scancode code) {
    SDL_Event event = {0};
    event.key.type = SDL_KEYDOWN;
    event.key.keysym.scancode = code;
    assert(SDL_PushEvent(&event) == 1);
    event.key.type = SDL_KEYUP;
    assert(SDL_PushEvent(&event) == 1);
}

static void keyboard(void) {
    int32_t keys[16] = {0};
    tap(SDL_SCANCODE_P);
    tap(SDL_SCANCODE_W);
    roina_input(keys, 10);
    assert(!keys[3] && keys[7] && !host.pad_init);
    tap(SDL_SCANCODE_P);
    tap(SDL_SCANCODE_W);
    tap(SDL_SCANCODE_Z);
    roina_input(keys, 16);
    assert(!keys[3] && !keys[7] && !keys[14]);
    assert(keys[15] == ((1 << 15) | (1 << 22) | (1 << 25)));
    tap(SDL_SCANCODE_SPACE);
    roina_input(keys, 16);
    assert(keys[7] && !keys[15]);
    tap(SDL_SCANCODE_UP);
    tap(SDL_SCANCODE_RIGHT);
    roina_input(keys, 16);
    assert(keys[3] && !keys[4] && !keys[5] && keys[6]);
    roina_input(keys, 16);
    assert(!keys[3] && !keys[6]);
}

static void gamepad(void) {
    int32_t keys[16] = {0};
    roina_input(keys, 16);
    assert(!keys[10]);
    int id = SDL_JoystickAttachVirtual(SDL_JOYSTICK_TYPE_GAMECONTROLLER, 6, 16, 0);
    assert(id >= 0 && SDL_IsGameController(id));
    SDL_Joystick *js = SDL_JoystickOpen(id);
    assert(js);
    roina_input(keys, 16);
    assert(keys[10] == 1);
    assert(SDL_JoystickSetVirtualAxis(js, 0, -32768) == 0);
    assert(SDL_JoystickSetVirtualAxis(js, 1, 32675) == 0);
    assert(SDL_JoystickSetVirtualButton(js, SDL_CONTROLLER_BUTTON_A, 1) == 0);
    assert(SDL_JoystickSetVirtualButton(js, SDL_CONTROLLER_BUTTON_START, 1) == 0);
    assert(SDL_JoystickSetVirtualButton(js, SDL_CONTROLLER_BUTTON_DPAD_RIGHT, 1) == 0);
    roina_input(keys, 16);
    assert(keys[11] == -32767 && keys[12] == 32675);
    assert(keys[13] == (1 | (1 << 9) | (1 << 15)));
    SDL_JoystickClose(js);
    assert(SDL_JoystickDetachVirtual(id) == 0);
    roina_input(keys, 16);
    assert(!keys[10] && !keys[11] && !keys[12] && !keys[13]);
}

static void exercise(int available) {
    SDL_SetMainReady();
    SDL_setenv("SDL_VIDEODRIVER", "dummy", 1);
    SDL_setenv("SDL_AUDIODRIVER", available ? "dummy" : "missing", 1);
    SDL_SetHint(SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS, "1");
    assert(SDL_Init(SDL_INIT_VIDEO) == 0);
    host.window = SDL_CreateWindow("QA", 0, 0, 64, 64, SDL_WINDOW_HIDDEN);
    assert(host.window);
    keyboard();
    gamepad();

    float pcm[24000] = {0};
    assert(roina_sound(NULL, 0) == 1 && !host.audio);
    assert(!roina_sound(pcm, 1) && !host.audio);
    assert(roina_sound(pcm, 1600) == available);
    if (available) {
        SDL_PauseAudioDevice(host.audio, 1); // Make queue size assertions independent of scheduling.
        assert(roina_sound(NULL, 0) == 1);
        assert(roina_sound(pcm, 24000) == 1);
        assert(!roina_sound(pcm, 2));
        assert(SDL_GetQueuedAudioSize(host.audio) == sizeof pcm);
        assert(roina_sound(NULL, 0) == 1 && !SDL_GetQueuedAudioSize(host.audio));
    }
    roina_close();
    assert(!host.audio && !host.audio_tried && !host.pad && !host.pad_init);
}

int main(void) {
    exercise(0);
    exercise(1);
    puts("SDL2 virtual controller, keyboard, dummy and unavailable audio passed");
    return 0;
}
