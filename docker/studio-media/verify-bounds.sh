#!/bin/sh
# This entrypoint executes inside each isolated media container. Reject daemons
# which silently ignore CPU, memory, swap or PID limits; cgroup v2 is required.
set -eu
fail() { echo "WORKER_BOUNDS_UNVERIFIED: $1" >&2; exit 78; }
numeric() { case "$1" in ''|*[!0-9]*) return 1;; *) return 0;; esac; }
root=/sys/fs/cgroup
[ -r "$root/memory.max" ] && [ -r "$root/memory.swap.max" ] && [ -r "$root/cpu.max" ] && [ -r "$root/pids.max" ] || fail "cgroup v2 limits missing"
memory=$(cat "$root/memory.max")
swap=$(cat "$root/memory.swap.max")
pids=$(cat "$root/pids.max")
read -r quota period < "$root/cpu.max"
numeric "$memory" && [ "$memory" -gt 0 ] && [ "$memory" -le 2147483648 ] || fail "memory"
[ "$swap" = 0 ] || fail "swap"
numeric "$quota" && numeric "$period" && [ "$quota" -gt 0 ] && [ "$period" -gt 0 ] && [ "$quota" -le "$period" ] || fail "CPU"
numeric "$pids" && [ "$pids" -gt 0 ] && [ "$pids" -le 128 ] || fail "PIDs"
[ ! -e /dev/dri ] && [ ! -e /dev/nvidia0 ] || fail "GPU device"
if [ "${1:-}" = --receipt ]; then
  printf '{"memory_bytes":%s,"swap_bytes":%s,"cpu_quota":%s,"cpu_period":%s,"pids":%s}\n' "$memory" "$swap" "$quota" "$period" "$pids"
else
  exec "$@"
fi
