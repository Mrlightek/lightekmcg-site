# Real CPU inference regression fixture

This is the independently measured December 14, 2026 Linux benchmark output from chibi_cpu 1.0.0, seed 31057. The genuine PNG, still manifest, bundle export, original CLI logs and timing JSON are retained without re-encoding. The benchmark used Stable Diffusion 1.5 plus LCM-LoRA on an AMD EPYC 9V74 with four requested threads.

The regression tests replay retrieval of that stored output. They exercise the runtime-independent path even when the models, renderer and optional Python imaging dependencies are unavailable. The fixture includes the original CLI's failed offline attempt for comparison. No model weights or runtime binaries are included.
