/* What Blood can't do itself for `lib.blood`: load the engine from a path, keep state between calls (Blood has no
 * globals), and take the engine's callbacks. Cancel, log and exit only put their news in a queue, so that no Blood
 * code runs there; `call` and `text` are the mod's own `@c_fn` functions, as they have to answer at once. */

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#include <windows.h>
#else
#include <dlfcn.h>
#endif

#define PM_ABI 4u

typedef int64_t (*pm_call_fn)(uint64_t, uint32_t, uint64_t, const uint8_t *, size_t);
typedef int64_t (*pm_text_fn)(uint64_t, uint64_t);

/* `Callbacks` in native/src/engine.rs. */
typedef struct {
    pm_call_fn call;
    const uint8_t *(*result)(void);
    void (*cancel)(uint64_t);
    void (*log)(uint64_t, uint32_t, const uint8_t *, size_t);
    void (*exit)(uint64_t, uint32_t, const uint8_t *, size_t);
    pm_text_fn text;
} pm_callbacks;

/* ---------- the library: one for the process ---------- */

struct pm_library {
    uint32_t (*abi)(void);
    uint32_t (*init)(const pm_callbacks *, const uint8_t *, size_t, const uint8_t *, size_t);
    uint64_t (*start)(const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t);
    void (*stop)(uint64_t);
    void (*pause)(uint64_t, uint32_t);
    uint32_t (*pump)(uint32_t, uint64_t);
    void (*resolve)(uint64_t, const uint8_t *, size_t);
    uint32_t (*wants)(const uint8_t *, size_t);
    uint32_t (*event)(uint64_t, const uint8_t *, size_t, const uint8_t *, size_t);
    uint8_t *(*check)(const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *,
                      size_t, size_t *);
    void (*drop)(uint8_t *, size_t);
};

static struct pm_library lib;

static int lib_loaded;
static uint32_t lib_abi;

/* ---------- what belongs to the thread that runs the engine ---------- */

typedef struct pm_news {
    struct pm_news *next;
    uint32_t kind; /* 1 cancel, 2 log, 3 exit */
    uint32_t level; /* of a log line; 1 for a script that ended well */
    uint64_t id;
    size_t len;
    uint8_t data[];
} pm_news;

static _Thread_local int started;
static _Thread_local pm_news *first, *last;
static _Thread_local uint8_t *result;
static _Thread_local size_t result_cap;
static _Thread_local uint64_t context;
static _Thread_local uint8_t *checked;
static _Thread_local size_t checked_len;

static void tell(uint32_t kind, uint32_t level, uint64_t id, const uint8_t *data, size_t len) {
    pm_news *n = malloc(sizeof *n + len);
    if (!n) return;
    n->next = NULL;
    n->kind = kind;
    n->level = level;
    n->id = id;
    n->len = len;
    if (len) memcpy(n->data, data, len);
    if (last) last->next = n;
    else first = n;
    last = n;
}

static const uint8_t *on_result(void) { return result; }
static void on_cancel(uint64_t call) { tell(1, 0, call, NULL, 0); }
static void on_log(uint64_t script, uint32_t level, const uint8_t *text, size_t len) { tell(2, level, script, text, len); }
static void on_exit_(uint64_t script, uint32_t ok, const uint8_t *value, size_t len) { tell(3, ok, script, value, len); }

/* For the mod's callbacks: puts their answer where the engine reads it, and gives its length, or -1. */
int64_t pm_result_put(const uint8_t *bytes, size_t len) {
    if (len > result_cap) {
        size_t cap = len * 2 > 65536 ? len * 2 : 65536;
        uint8_t *grown = realloc(result, cap);
        if (!grown) return -1;
        result = grown;
        result_cap = cap;
    }
    if (len) memcpy(result, bytes, len);
    return (int64_t)len;
}

/* The bytes a callback was given; `out` is as long as they are. */
void pm_copy(uint8_t *out, size_t len, uint64_t from) {
    if (len && from) memcpy(out, (const void *)(uintptr_t)from, len);
}

void pm_context_set(uint64_t value) { context = value; }
uint64_t pm_context(void) { return context; }

/* The oldest news: its kind, or 0 when there is none. */
uint32_t pm_news_peek(uint32_t *level, uint64_t *id, uint64_t *len) {
    if (!first) return 0;
    *level = first->level;
    *id = first->id;
    *len = first->len;
    return first->kind;
}

/* Copies the oldest news' bytes into `out`, which is as long as they are, and forgets it. */
void pm_news_take(uint8_t *out, size_t len) {
    pm_news *n = first;
    if (!n) return;
    if (len && len <= n->len) memcpy(out, n->data, len);
    first = n->next;
    if (!first) last = NULL;
    free(n);
}

/* ---------- loading ---------- */

#ifdef _WIN32
static void *library_open(const char *path) {
    int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path, -1, NULL, 0);
    if (n <= 0) return NULL;
    wchar_t *wide = malloc((size_t)n * sizeof *wide);
    if (!wide) return NULL;
    MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path, -1, wide, n);
    HMODULE module = LoadLibraryW(wide);
    free(wide);
    return (void *)module;
}
static void *library_find(void *library, const char *name) { return (void *)GetProcAddress((HMODULE)library, name); }
static void library_close(void *library) { FreeLibrary((HMODULE)library); }
#else
static void *library_open(const char *path) { return dlopen(path, RTLD_NOW | RTLD_LOCAL); }
static void *library_find(void *library, const char *name) { return dlsym(library, name); }
static void library_close(void *library) { dlclose(library); }
#endif

/* 0 ok, 1 the library could not be loaded, 2 it lacks a function, 3 its version is another. The first one that
 * loads is used, and stays for the life of the process: its threads may run in it. */
uint32_t pm_open(const uint8_t *path, size_t len) {
    struct pm_library found = {0};
    char *name = malloc(len + 1);
    if (!name) return 1;
    memcpy(name, path, len);
    name[len] = 0;
    void *library = strlen(name) == len ? library_open(name) : NULL;
    free(name);
    if (!library) return 1;
#define FIND(field, symbol) \
    do { \
        void *at = library_find(library, symbol); \
        if (!at) { library_close(library); return 2; } \
        memcpy(&found.field, &at, sizeof at); \
    } while (0)
    FIND(abi, "ps_abi");
    lib_abi = found.abi();
    if (lib_abi != PM_ABI) {
        library_close(library);
        return 3;
    }
    FIND(init, "ps_init");
    FIND(start, "ps_start");
    FIND(stop, "ps_stop");
    FIND(pause, "ps_pause");
    FIND(pump, "ps_pump");
    FIND(resolve, "ps_resolve");
    FIND(wants, "ps_wants");
    FIND(event, "ps_event");
    FIND(check, "ps_check");
    FIND(drop, "ps_drop");
#undef FIND
    if (!lib_loaded) lib = found;
    lib_loaded = 1;
    return 0;
}

uint32_t pm_found_abi(void) { return lib_abi; }

/* ---------- the calls ---------- */

/* 0 ok, 1 not loaded, 2 started on this thread already, 3 the engine did not start. */
uint32_t pm_init(pm_call_fn call, pm_text_fn text, const uint8_t *functions, size_t functions_len, const uint8_t *dir,
                 size_t dir_len) {
    if (!lib_loaded) return 1;
    if (started) return 2;
    pm_callbacks callbacks = {call, on_result, on_cancel, on_log, on_exit_, text};
    if (lib.init(&callbacks, functions, functions_len, dir, dir_len) != 0) return 3;
    started = 1;
    return 0;
}

uint64_t pm_start(const uint8_t *name, size_t name_len, const uint8_t *code, size_t code_len, const uint8_t *args,
                  size_t args_len) {
    return started ? lib.start(name, name_len, code, code_len, args, args_len) : 0;
}
void pm_stop(uint64_t script) {
    if (started) lib.stop(script);
}
void pm_pause(uint64_t script, uint32_t paused) {
    if (started) lib.pause(script, paused);
}
uint32_t pm_pump(uint32_t kind, uint64_t budget_us) { return started ? lib.pump(kind, budget_us) : 0; }
void pm_resolve(uint64_t call, const uint8_t *value, size_t len) {
    if (started) lib.resolve(call, value, len);
}
uint32_t pm_wants(const uint8_t *name, size_t len) { return started ? lib.wants(name, len) : 0; }
uint32_t pm_event(uint64_t script, const uint8_t *name, size_t name_len, const uint8_t *value, size_t len) {
    return started ? lib.event(script, name, name_len, value, len) : 0;
}

/* The length of the errors, to be fetched with `pm_checked`, or -1 when the script could not be checked. Needs no
 * `pm_init`, and runs on any thread. */
int64_t pm_check(const uint8_t *dir, size_t dir_len, const uint8_t *name, size_t name_len, const uint8_t *code,
                 size_t code_len, const uint8_t *args, size_t args_len) {
    if (!lib_loaded) return -1;
    size_t len = 0;
    uint8_t *errors = lib.check(dir, dir_len, name, name_len, code, code_len, args, args_len, &len);
    if (!errors) return -1;
    free(checked);
    checked = malloc(len ? len : 1);
    checked_len = checked ? len : 0;
    if (checked && len) memcpy(checked, errors, len);
    lib.drop(errors, len);
    return checked ? (int64_t)len : -1;
}

void pm_checked(uint8_t *out, size_t len) {
    if (len && len <= checked_len) memcpy(out, checked, len);
    free(checked);
    checked = NULL;
    checked_len = 0;
}
