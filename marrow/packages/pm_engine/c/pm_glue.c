/* What Blood can't do itself for `lib.blood`: load the engine from a path, keep state (Blood has no globals) and take
 * the engine's callbacks without any Blood code running in them.
 *
 * The engine runs on a thread of its own, and the two threads take turns: one of them waits whenever the other runs.
 * The game thread posts a command and waits. A callback of the engine puts down a request, wakes the game thread and
 * waits for the reply, so the mod answers it from the hook that called, with whatever that hook can reach. Before it
 * replies it may post further commands, which the engine runs inside that same callback, as if the callback had called
 * them: that is how the Java host nests them.
 *
 * The thread stays for the life of the process, asleep between commands: it owns the engine (a thread local of the
 * library), which may not move to another thread, and the library is never unloaded anyway. The end of the process
 * ends it, also with a request open, as it holds no lock while it waits. */

#include <stdatomic.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#include <windows.h>
#else
#include <dlfcn.h>
#include <pthread.h>
#include <sched.h>
#include <time.h>
#endif

#define PM_ABI 4u

/* How long a thread looks for its turn before it sleeps. Waking a sleeping thread takes several microseconds, and the
 * other one mostly hands the turn back within a few. */
#define PM_SPIN_US 50

/* What the engine's thread may use of the stack: scripts compute there before PsychoScript moves them away. */
#define PM_STACK ((size_t)16 << 20)

typedef int64_t (*pm_call_fn)(uint64_t, uint32_t, uint64_t, const uint8_t *, size_t);

/* `Callbacks` in native/src/engine.rs. */
typedef struct {
    pm_call_fn call;
    const uint8_t *(*result)(void);
    void (*cancel)(uint64_t);
    void (*log)(uint64_t, uint32_t, const uint8_t *, size_t);
    void (*exit)(uint64_t, uint32_t, const uint8_t *, size_t);
    int64_t (*text)(uint64_t, uint64_t);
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

/* ---------- taking turns ---------- */

#ifdef _WIN32
typedef struct {
    SRWLOCK lock;
    CONDITION_VARIABLE cond;
} pm_sleep;
static void sleep_init(pm_sleep *s) {
    InitializeSRWLock(&s->lock);
    InitializeConditionVariable(&s->cond);
}
static void sleep_lock(pm_sleep *s) { AcquireSRWLockExclusive(&s->lock); }
static void sleep_unlock(pm_sleep *s) { ReleaseSRWLockExclusive(&s->lock); }
static void sleep_wait(pm_sleep *s) { SleepConditionVariableSRW(&s->cond, &s->lock, INFINITE, 0); }
static void sleep_wake(pm_sleep *s) { WakeConditionVariable(&s->cond); }
static uint64_t now_us(void) {
    static LARGE_INTEGER per_second;
    LARGE_INTEGER now;
    if (!per_second.QuadPart) QueryPerformanceFrequency(&per_second);
    QueryPerformanceCounter(&now);
    return (uint64_t)(now.QuadPart * 1000000 / per_second.QuadPart);
}
static void relax(void) { YieldProcessor(); }
#else
typedef struct {
    pthread_mutex_t lock;
    pthread_cond_t cond;
} pm_sleep;
static void sleep_init(pm_sleep *s) {
    pthread_mutex_init(&s->lock, NULL);
    pthread_cond_init(&s->cond, NULL);
}
static void sleep_lock(pm_sleep *s) { pthread_mutex_lock(&s->lock); }
static void sleep_unlock(pm_sleep *s) { pthread_mutex_unlock(&s->lock); }
static void sleep_wait(pm_sleep *s) { pthread_cond_wait(&s->cond, &s->lock); }
static void sleep_wake(pm_sleep *s) { pthread_cond_signal(&s->cond); }
static uint64_t now_us(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (uint64_t)t.tv_sec * 1000000u + (uint64_t)t.tv_nsec / 1000u;
}
static void relax(void) { sched_yield(); }
#endif

/* One direction: posted by one thread, waited for by the other. What is written before a post is read after the wait,
 * and as the two take turns, nothing else needs a lock. */
typedef struct {
    _Alignas(64) atomic_uint posted;
    atomic_uint sleeping;
    uint32_t seen; /* of the waiter */
    pm_sleep sleep;
} pm_signal;

static void post(pm_signal *s) {
    /* Sequentially consistent, as the waiter's two steps: one of us sees the other. */
    atomic_fetch_add(&s->posted, 1);
    if (atomic_load(&s->sleeping)) {
        sleep_lock(&s->sleep);
        sleep_wake(&s->sleep);
        sleep_unlock(&s->sleep);
    }
}

static void await(pm_signal *s) {
    uint64_t until = 0;
    for (unsigned spins = 1; atomic_load_explicit(&s->posted, memory_order_acquire) == s->seen; spins++) {
        relax();
        if (spins % 64) continue;
        if (!until) until = now_us() + PM_SPIN_US;
        else if (now_us() >= until) {
            sleep_lock(&s->sleep);
            atomic_store(&s->sleeping, 1);
            while (atomic_load(&s->posted) == s->seen) sleep_wait(&s->sleep);
            atomic_store(&s->sleeping, 0);
            sleep_unlock(&s->sleep);
            break;
        }
    }
    s->seen++;
}

/* ---------- what the two threads tell each other ---------- */

enum { OP_INIT, OP_START, OP_STOP, OP_PAUSE, OP_PUMP, OP_RESOLVE, OP_WANTS, OP_EVENT };
enum { DONE, ASK_CALL, ASK_TEXT, ASK_CANCEL, ASK_LOG, ASK_EXIT };
enum { REPLY_NONE, REPLY_VALUE, REPLY_PENDING };

typedef struct {
    uint32_t op;
    uint64_t a, b;
    const uint8_t *p[3];
    size_t n[3];
} pm_command;

typedef struct {
    pm_signal to_engine, to_game;

    /* from the game: a command, or the reply to the request that is open */
    int commands;
    pm_command command;
    uint32_t reply;
    const uint8_t *reply_bytes;
    size_t reply_len;

    /* from the engine: a request, or that the command is done */
    uint32_t asks;
    uint64_t script, id, call;
    uint32_t level;
    const uint8_t *data;
    size_t len;
    uint64_t returned;

    uint32_t open; /* requests without a reply, of the game thread */

    /* of the engine's thread: since when it is at a pump whose first post is yet to come, and how long that took it */
    uint64_t began, held;
} pm_thread;

/* ---------- the engine's thread ---------- */

static _Thread_local pm_thread *engine_side;
static _Thread_local uint8_t *result;
static _Thread_local size_t result_cap;

static void serve(pm_thread *t);

/* Before a post: the first one of a pump ends its time. */
static void stop_clock(pm_thread *t) {
    if (!t->began) return;
    t->held = now_us() - t->began;
    t->began = 0;
}

/* Hands the turn over until the game replies; the commands it posts meanwhile run here. */
static void ask(pm_thread *t, uint32_t what, uint64_t script, uint64_t id, uint64_t call, uint32_t level,
                const uint8_t *data, size_t len) {
    t->asks = what;
    t->script = script;
    t->id = id;
    t->call = call;
    t->level = level;
    t->data = data;
    t->len = len;
    stop_clock(t);
    post(&t->to_game);
    for (;;) {
        await(&t->to_engine);
        if (!t->commands) return;
        serve(t);
    }
}

static int64_t give(const uint8_t *bytes, size_t len) {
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

static int64_t on_call(uint64_t script, uint32_t function, uint64_t call, const uint8_t *args, size_t len) {
    /* Tag 10, an error: its name and its message, each with its length. */
    static const uint8_t unanswered[] = "\x0a\x05\0\0\0Error\x16\0\0\0the mod gave no answer";
    pm_thread *t = engine_side;
    ask(t, ASK_CALL, script, function, call, 0, args, len);
    if (t->reply == REPLY_PENDING) return -1;
    if (t->reply == REPLY_VALUE) return give(t->reply_bytes, t->reply_len);
    return give(unanswered, sizeof unanswered - 1);
}

static int64_t on_text(uint64_t script, uint64_t object) {
    pm_thread *t = engine_side;
    ask(t, ASK_TEXT, script, object, 0, 0, NULL, 0);
    return give(t->reply_bytes, t->reply == REPLY_VALUE ? t->reply_len : 0);
}

static const uint8_t *on_result(void) { return result; }
static void on_cancel(uint64_t call) { ask(engine_side, ASK_CANCEL, 0, 0, call, 0, NULL, 0); }
static void on_log(uint64_t script, uint32_t level, const uint8_t *text, size_t len) {
    ask(engine_side, ASK_LOG, script, 0, 0, level, text, len);
}
static void on_exit_(uint64_t script, uint32_t ok, const uint8_t *value, size_t len) {
    ask(engine_side, ASK_EXIT, script, 0, 0, ok, value, len);
}

/* Runs the command the game posted and says that it is done. */
static void serve(pm_thread *t) {
    static const pm_callbacks callbacks = {on_call, on_result, on_cancel, on_log, on_exit_, on_text};
    pm_command c = t->command; /* a command inside this one writes over it */
    uint64_t r = 0;
    switch (c.op) {
    case OP_INIT: r = lib.init(&callbacks, c.p[0], c.n[0], c.p[1], c.n[1]); break;
    case OP_START: r = lib.start(c.p[0], c.n[0], c.p[1], c.n[1], c.p[2], c.n[2]); break;
    case OP_STOP: lib.stop(c.a); break;
    case OP_PAUSE: lib.pause(c.a, (uint32_t)c.b); break;
    case OP_PUMP:
        t->began = now_us();
        r = lib.pump((uint32_t)c.a, c.b);
        break;
    case OP_RESOLVE: lib.resolve(c.a, c.p[0], c.n[0]); break;
    case OP_WANTS: r = lib.wants(c.p[0], c.n[0]); break;
    case OP_EVENT: r = lib.event(c.a, c.p[0], c.n[0], c.p[1], c.n[1]); break;
    }
    t->returned = r;
    t->asks = DONE;
    stop_clock(t);
    post(&t->to_game);
}

#ifdef _WIN32
static DWORD WINAPI engine_main(void *arg)
#else
static void *engine_main(void *arg)
#endif
{
    pm_thread *t = arg;
    engine_side = t;
    for (;;) {
        await(&t->to_engine);
        if (!t->commands) continue; /* never: the game replies only to an open request */
        int init = t->command.op == OP_INIT;
        serve(t);
        /* The engine did not start: nothing will come. `t` is left, as this thread may still be posting. */
        if (init && t->returned != 0) break;
    }
    return 0;
}

static int engine_thread(pm_thread *t) {
    sleep_init(&t->to_engine.sleep);
    sleep_init(&t->to_game.sleep);
#ifdef _WIN32
    HANDLE thread = CreateThread(NULL, PM_STACK, engine_main, t, STACK_SIZE_PARAM_IS_A_RESERVATION, NULL);
    if (!thread) return 0;
    CloseHandle(thread);
#else
    pthread_attr_t attr;
    pthread_t thread;
    pthread_attr_init(&attr);
    pthread_attr_setstacksize(&attr, PM_STACK);
    pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
    int failed = pthread_create(&thread, &attr, engine_main, t);
    pthread_attr_destroy(&attr);
    if (failed) return 0;
#endif
    return 1;
}

/* ---------- the game's side ---------- */

/* The engine of this thread, which alone may use it. */
static _Thread_local pm_thread *mine;

static uint32_t turn(pm_thread *t) {
    post(&t->to_engine);
    await(&t->to_game);
    if (t->asks != DONE) t->open++;
    return t->asks;
}

static uint32_t command(pm_thread *t, uint32_t op, uint64_t a, uint64_t b, const uint8_t *p0, size_t n0,
                        const uint8_t *p1, size_t n1, const uint8_t *p2, size_t n2) {
    t->command = (pm_command){op, a, b, {p0, p1, p2}, {n0, n1, n2}};
    t->commands = 1;
    return turn(t);
}

/* Replies to the request that is open and gives what comes next: DONE when there is none. */
uint32_t pm_reply(uint32_t reply, const uint8_t *bytes, size_t len) {
    pm_thread *t = mine;
    if (!t || !t->open) return DONE;
    t->open--;
    t->commands = 0;
    t->reply = reply;
    t->reply_bytes = bytes;
    t->reply_len = len;
    return turn(t);
}

/* For the commands during which the engine asks nothing; were it to, it would go on without an answer. */
static uint64_t finished(pm_thread *t, uint32_t asks) {
    while (asks != DONE) asks = pm_reply(REPLY_NONE, NULL, 0);
    return t->returned;
}

/* 0 ok, 1 not loaded, 2 started on this thread already, 3 the engine did not start. */
uint32_t pm_init(const uint8_t *functions, size_t functions_len, const uint8_t *dir, size_t dir_len) {
    if (!lib_loaded) return 1;
    if (mine) return 2;
    /* The signals are each in a line of their own, which `calloc` does not promise. */
    void *memory = calloc(1, sizeof(pm_thread) + 63);
    if (!memory) return 3;
    pm_thread *t = (pm_thread *)(((uintptr_t)memory + 63) & ~(uintptr_t)63);
    if (!engine_thread(t)) {
        free(memory);
        return 3;
    }
    mine = t;
    if (finished(t, command(t, OP_INIT, 0, 0, functions, functions_len, dir, dir_len, NULL, 0)) != 0) {
        mine = NULL;
        return 3;
    }
    return 0;
}

uint64_t pm_start(const uint8_t *name, size_t name_len, const uint8_t *code, size_t code_len, const uint8_t *args,
                  size_t args_len) {
    if (!mine) return 0;
    return finished(mine, command(mine, OP_START, 0, 0, name, name_len, code, code_len, args, args_len));
}
/* These two give what comes next, as the engine may ask during them; `pm_returned` has what they gave when done. */
uint32_t pm_stop(uint64_t script) {
    return mine ? command(mine, OP_STOP, script, 0, NULL, 0, NULL, 0, NULL, 0) : DONE;
}
uint32_t pm_pump(uint32_t kind, uint64_t budget_us) {
    return mine ? command(mine, OP_PUMP, kind, budget_us, NULL, 0, NULL, 0, NULL, 0) : DONE;
}
uint64_t pm_returned(void) { return mine ? mine->returned : 0; }
uint64_t pm_held(void) { return mine ? mine->held : 0; }

/* Seconds since 1970: Marrow has no clock of the calendar for a mod. */
uint64_t pm_unix_seconds(void) {
#ifdef _WIN32
    FILETIME now;
    GetSystemTimeAsFileTime(&now);
    uint64_t ticks = ((uint64_t)now.dwHighDateTime << 32) | now.dwLowDateTime;
    return ticks / 10000000u - 11644473600ull;
#else
    return (uint64_t)time(NULL);
#endif
}

void pm_pause(uint64_t script, uint32_t paused) {
    if (mine) finished(mine, command(mine, OP_PAUSE, script, paused, NULL, 0, NULL, 0, NULL, 0));
}
void pm_resolve(uint64_t call, const uint8_t *value, size_t len) {
    if (mine) finished(mine, command(mine, OP_RESOLVE, call, 0, value, len, NULL, 0, NULL, 0));
}
uint32_t pm_wants(const uint8_t *name, size_t len) {
    if (!mine) return 0;
    return (uint32_t)finished(mine, command(mine, OP_WANTS, 0, 0, name, len, NULL, 0, NULL, 0));
}
uint32_t pm_event(uint64_t script, const uint8_t *name, size_t name_len, const uint8_t *value, size_t len) {
    if (!mine) return 0;
    return (uint32_t)finished(mine, command(mine, OP_EVENT, script, 0, name, name_len, value, len, NULL, 0));
}

/* What the open request says; only right after it arrived, as a command inside it overwrites it. */
void pm_request(uint64_t *script, uint64_t *id, uint64_t *call, uint32_t *level, uint64_t *len) {
    if (!mine) return;
    *script = mine->script;
    *id = mine->id;
    *call = mine->call;
    *level = mine->level;
    *len = mine->len;
}

/* Its bytes, which the engine keeps until the reply; `out` is as long as they are. */
void pm_request_data(uint8_t *out, size_t len) {
    if (mine && len && len == mine->len) memcpy(out, mine->data, len);
}

uint32_t pm_open_requests(void) { return mine ? mine->open : 0; }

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

/* ---------- the type checker, on the caller's thread ---------- */

static _Thread_local uint8_t *checked;
static _Thread_local size_t checked_len;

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
