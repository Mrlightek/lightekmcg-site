// Local sd-cli admission guard. This runs in the actual native worker before
// argument parsing, model loading or inference. It never raises a limit.
#pragma once
#include <sys/resource.h>
#include <sys/mman.h>
#include <cerrno>
#include <cstdio>
#include <cstring>
#ifdef __APPLE__
#include <mach/mach.h>
#endif

static bool ltk_mapping_rejected(int flags, int &failure) {
    // Reserve virtual space only; never touch pages of a successful mapping.
    void *p = mmap(nullptr, 5120ULL * 1024 * 1024 + 4096,
                   PROT_READ | PROT_WRITE, flags | MAP_ANON, -1, 0);
    if (p == MAP_FAILED) {
        failure = errno;
        return failure == ENOMEM;
    }
    munmap(p, 5120ULL * 1024 * 1024 + 4096);
    failure = 0;
    return false;
}

// -1 permits the existing main; 0 is a successful proof-only invocation;
// 86 is reserved for a failed hard-cap proof.
static int ltk_cpu_guard(int argc, const char *const *argv) {
    const bool proof = argc == 2 && std::strcmp(argv[1], "--lightek-cpu-limit-proof") == 0;
    const rlim_t ceiling = 5120ULL * 1024 * 1024;
    struct rlimit limit = {};
    const char *limit_phase = "read-inherited";
    int limit_errno = 0;
    bool bounded = false;
    if (getrlimit(RLIMIT_AS, &limit) != 0) {
        limit_errno = errno;
    } else {
        rlim_t cap = ceiling;
        if (limit.rlim_cur != RLIM_INFINITY && limit.rlim_cur < cap) cap = limit.rlim_cur;
        if (limit.rlim_max != RLIM_INFINITY && limit.rlim_max < cap) cap = limit.rlim_max;
        const struct rlimit requested = {cap, cap};
        if (cap == 0) {
            limit_phase = "empty-inherited-limit";
        } else if (setrlimit(RLIMIT_AS, &requested) != 0) {
            limit_errno = errno;
            limit_phase = "set-address-space";
        } else if (getrlimit(RLIMIT_AS, &limit) != 0) {
            limit_errno = errno;
            limit_phase = "read-back";
        } else {
            bounded = limit.rlim_cur == cap && limit.rlim_max == cap;
            limit_phase = bounded ? "verified" : "read-back-mismatch";
        }
    }
    int shared_errno = 0, private_errno = 0;
    const bool shared = bounded && ltk_mapping_rejected(MAP_SHARED, shared_errno);
    const bool priv = bounded && ltk_mapping_rejected(MAP_PRIVATE, private_errno);
    const bool passed = bounded && shared && priv;
    if (proof || !passed) {
        // Diagnostic only. A Mach size measurement can explain a rejected
        // setrlimit on macOS, but can never qualify the memory ceiling.
        unsigned long long virtual_size = 0;
#ifdef __APPLE__
        mach_task_basic_info_data_t info = {};
        mach_msg_type_number_t count = MACH_TASK_BASIC_INFO_COUNT;
        if (task_info(mach_task_self(), MACH_TASK_BASIC_INFO,
                      reinterpret_cast<task_info_t>(&info), &count) == KERN_SUCCESS) {
            virtual_size = static_cast<unsigned long long>(info.virtual_size);
        }
#endif
        std::fprintf(proof ? stdout : stderr,
                     "{\"method\":\"native-entry-v1\",\"softBytes\":%llu,\"hardBytes\":%llu,"
                     "\"sharedMappingRejected\":%s,\"privateMappingRejected\":%s,"
                     "\"oversizedMappingRejected\":%s,\"sharedMappingErrno\":%d,\"privateMappingErrno\":%d,\"limitPhase\":\"%s\",\"limitErrno\":%d,\"virtualSizeBytes\":%llu}\n",
                     bounded ? static_cast<unsigned long long>(limit.rlim_cur) : 0ULL,
                     bounded ? static_cast<unsigned long long>(limit.rlim_max) : 0ULL,
                     shared ? "true" : "false", priv ? "true" : "false",
                     passed ? "true" : "false", shared_errno, private_errno,
                     limit_phase, limit_errno, virtual_size);
    }
    return passed ? (proof ? 0 : -1) : 86;
}
