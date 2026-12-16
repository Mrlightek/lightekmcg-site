# Persistent Studio resources

## Storage audit

| Surface | Existing store | Integration |
| --- | --- | --- |
| Rails Studio | PostgreSQL `StudioAsset`, JSONB metadata, owner/site scope, Active Storage attachments and the unique owner/request key | Generated stills are regular image assets. Reusable structured entries use the same model with kind `resource` and a versioned metadata envelope. A partial GIN index supports scoped JSONB filters. General media pickers continue to receive media. |
| Rails projects and scenes | `StudioProject`, `StudioScene`, scene-object definitions and JSONB timeline settings. Studio already has a built-in recipe catalog and a scene-application service. | Saved components and assemblies are library records that can be reused across scenes. Scene state stays authoritative in its current models. |
| Rails Nevaeh | The workspace worker already supplies Studio capabilities to Nevaeh. `NevaehOsMemory` stores consent-scoped personal text. Resolution observations and playbooks serve evaluation cohorts and adoption decisions. | `studio.workspace.library.resources` uses the authenticated Studio worker. Production procedures and outcomes use Studio's resource library. Personal memory and dispatch receipts retain their own contracts. |
| Standalone Studio | Self-contained project/character files, local media directories, the local HTTP bridge and SQLite for workflow history | Existing project files and workflow history keep their formats. The asset directory stores the supplied stills and an independent SQLite catalog for reusable JSON records. Desktop Nevaeh uses the same catalog before local model interpretation. |
| CPU package | One asset directory per render, files hashed in JSON, an exact request fingerprint, and local failure records. JSON/NDJSON exports reference those directories. | Studio ships the supplied CPU code, DGL definitions, prompt presets, schema, model utilities, and original tests. Model downloads and inference remain local setup options. Manifest import copies verified files into existing storage. |

## Working with the library

Studio's **Saved resources** control in Character Creator searches local saved assets and opens their record. A saved still can be used through the existing portrait preparation path.

The standalone bridge accepts a typed request at `POST /api/library`. Desktop Nevaeh accepts the same request as `{"library": request}` at `POST /api/nevaeh`. Both use the existing local origin and Studio token checks. Local persistent storage needs no Rails connection. `CHIBI_LIBRARY` can point Studio and the CLI at an existing local library.

| Action | Inputs and effect |
| --- | --- |
| `search` | Optional `query` and `kind`. Searches saved names, tags and metadata. Structured kinds include `component`, `recipe`, `anatomy`, `pigmentation`, `material`, `hairstyle`, `wardrobe`, `pose`, `animation`, `procedure`, `outcome` and `assembly`. Use `still` to select image assets. |
| `get` | Resource ID, still UUID, or exact still request digest. `include_image` returns a bounded inline PNG for portrait import. |
| `put` | `kind`, `name`, and JSON object `data`. Updates also require the ID and current `revision`. Procedures carry steps and validation evidence. Outcomes carry an approach and success or failure status. Evidence is authored by the caller. |
| `combine` | `name` and named `parts` mapping slots to existing resources. Saves the component revisions and their contents as an assembly snapshot. |
| `failures` | Local inference failure records with an optional exact request digest. Explicitly recorded failed approaches are searchable as `outcome` resources. |
| `generate` | Local execution only. Supply the ID of a saved still recipe or an assembly containing a `recipe` slot. Recipe data uses the supplied generator's supported still options and a fixed integer seed. Assemblies can supply existing wardrobe, hairstyle, pigmentation and pose selections through their `data.key` values. Generation uses CPU configuration from the supplied implementation. |

The authenticated Rails lookup capability, `studio.workspace.library.lookup`, accepts `search` and `get`. The write-capable workspace action accepts `search`, `get`, `put`, `combine`, and `import_still`. The import action takes one v1 manifest record and its declared filename-to-base64 files. It verifies the PNG dimensions, content UUID, size and checksums. Repeated copies share one `StudioAsset` per workspace owner and content UUID. Rails uses the existing attachments to deliver the image and retain the source files. Rails receives generated files through import. The local Studio worker runs CPU inference.

### Import an existing export

Keep the exported manifest with its library-relative asset directories.

```sh
python3 studio-desktop/studio_asset_library.py /path/to/library/export/manifest.ndjson
MANIFEST=/path/to/library/export/manifest.ndjson USER_ID=123 SITE_ID=45 \
  bin/rails studio:import_stills
```

The Rails task applies the existing Studio workspace authorization. Omit `SITE_ID` for personal Studio scope. The original source ZIP contains the generator and its tests. A generated asset manifest needs its accompanying files. The retained benchmark fixture under `studio-desktop/test/fixtures/chibi-cpu-benchmark` contains a real generated PNG, its asset record, the manifest export and the original measurements.

### Reuse and retry

Retrieve by UUID or request digest even when model weights, Pillow, OpenCV, the inference executable and Ollama are missing. The renderer first checks the exact request fingerprint when its runtime is available. When runtime pieces are absent, it can reuse one unambiguous stored recipe, checking still integrity and fingerprints for the dependencies that remain available. Older v1 records support this fallback when their manifest contains the necessary recipe information. An ambiguous recipe can still be retrieved by exact UUID. Failed runs retain the request and log. An exact known failed request requires an explicit force retry when the runtime is available.

For inference setup, use the supplied `studio-desktop/chibi_cpu/INSTALL.md` in a writable checkout. Point Studio at that installation through `SD_CLI` and `CHIBI_MODELS`. Set `CHIBI_PYTHON` to the installation's `.venv/bin/python` if Studio uses a different Python, and set `CHIBI_LIBRARY` to point to existing outputs. The macOS bundle includes the capability source. Model weights and an executable are local runtime inputs.

## Branch layout

`develop` contains the Rails workspace and media library. It now carries the portable CPU package, local catalog and regression fixture. The companion `studio/persistent-cpu-desktop` branch targets `studio/standalone-desktop` and wires the same package into the application bridge, Character Creator and macOS build staging.

## Verification

| Check | Result |
| --- | --- |
| Original CPU package tests | 28 passed. Both upstream test files remain byte-for-byte intact. |
| Portable catalog and fixture | Three tests passed, covering repeated import, digest verification, new CLI processes, retrieval using the original v1 manifest without model weights or an inference binary, stale revisions and assembly snapshots. |
| Desktop and Nevaeh bridge | One lifecycle test passed on Linux. It starts two Studio processes, checks local authentication, repeats the saved request with inference unavailable, retrieves the original PNG by digest and saves a revised assembly alongside the original. |
| Rails storage | Two tests and 25 assertions passed against PostgreSQL 17.12 with Rails 8.0.5.1 and Active Storage in an isolated app. The test ran the migration, production workspace worker, access object, asset model, resource service and existing PostgreSQL table definitions. The isolated harness supplied a minimal User model and disk service. The full application boot remains blocked here by unavailable private Git gems. |
| Real CPU inference | The retained fixture was generated independently on Linux in 57.05 seconds with a peak RSS of 4,495.4 MiB. The tests reuse that exact PNG and its measurements. |
| macOS Big Sur | Native build and runtime acceptance are pending on Intel hardware. |

Run the targeted tests from the repository root:

```sh
python3 studio-desktop/chibi_cpu/tests/selftest.py
python3 studio-desktop/test/studio-asset-library.py
bin/rails test test/services/studio/library/resources_test.rb
```

On the desktop companion branch, also run `python3 studio-desktop/test/studio-asset-library-http.py`. The original CPU package tests require the pinned Python imaging dependencies. The portable catalog and desktop retrieval do not require inference dependencies.
