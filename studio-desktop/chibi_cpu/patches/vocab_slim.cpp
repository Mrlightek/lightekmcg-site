// chibi_cpu/patches/vocab_slim.cpp  -- replaces src/tokenizers/vocab/vocab.cpp in the pinned stable-diffusion.cpp checkout.
// Why: upstream embeds ~100 MB of Gemma/Mistral/Qwen/T5 vocabularies as C arrays; compiling that one file needed
// >3.9 GB of compiler RAM (GCC 13, OOM-killed on a 4 GB box). SD1.5 only needs the CLIP merges.
// Cost: the SD1.5 path is unaffected; models that need the other tokenizers (SD3/Flux/Qwen/Gemma-based) will not
// work with a slim build. Re-run bootstrap.sh --full-vocab to restore upstream behaviour.
#include "vocab.h"
#include "clip_merges.hpp"

std::string load_clip_merges() {
    return std::string(reinterpret_cast<const char*>(clip_merges_utf8_c_str), sizeof(clip_merges_utf8_c_str));
}
std::string load_qwen2_merges() { return std::string(); }
std::string load_mistral_merges() { return std::string(); }
std::string load_mistral_vocab_json() { return std::string(); }
std::string load_t5_tokenizer_json() { return std::string(); }
std::string load_umt5_tokenizer_json() { return std::string(); }
std::string load_gemma_merges() { return std::string(); }
std::string load_gemma_vocab_json() { return std::string(); }
