"""Open Image Denoise 2 CPU C API for the managed Intel runtime."""
import ctypes as c
import sys
from pathlib import Path

LIB = Path(sys.prefix) / ("lib/libOpenImageDenoise.dylib" if sys.platform == "darwin" else "lib/libOpenImageDenoise.so")


def denoiser(np):
    lib = c.CDLL(str(LIB))
    ptr, string, size = c.c_void_p, c.c_char_p, c.c_size_t

    def bind(name, result, *args):
        f = getattr(lib, "oidn" + name)
        f.argtypes = list(args)
        f.restype = result
        return f

    error = bind("GetDeviceError", c.c_int, ptr, c.POINTER(string))
    release = bind("ReleaseDevice", None, ptr)
    destroy = bind("ReleaseFilter", None, ptr)
    image = bind("SetSharedFilterImage", None, ptr, string, ptr, c.c_int, *([size]*5))
    create = bind("NewFilter", ptr, ptr, string)
    option = bind("SetFilterBool", None, ptr, string, c.c_bool)
    commit = bind("CommitFilter", None, ptr)
    execute = bind("ExecuteFilter", None, ptr)
    device = bind("NewDevice", ptr, c.c_int)(1)

    def check():
        message = string()
        if error(device, c.byref(message)):
            raise RuntimeError((message.value or b"OIDN failure").decode(errors="replace"))

    if not device:
        check()
        raise RuntimeError("No CPU device")
    try:
        bind("CommitDevice", None, ptr)(device)
        check()
    except Exception:
        release(device)
        raise

    def apply(rgb):
        a = np.ascontiguousarray(rgb, dtype=np.float32)
        h,w,channels = a.shape
        if channels != 3:
            raise ValueError("Expected RGB")
        out = np.empty_like(a)
        f = create(device, b"RT")
        if not f:
            check()
            raise RuntimeError("No OIDN RT filter")
        try:
            image(f,b"color",a.ctypes.data,3,w,h,0,0,0)
            image(f,b"output",out.ctypes.data,3,w,h,0,0,0)
            option(f,b"hdr",True)
            commit(f)
            check()
            execute(f)
            check()
            return out
        finally:
            destroy(f)
    return apply, lambda: release(device)
