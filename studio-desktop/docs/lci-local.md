# LCI 1.0.0 in Studio

Open a Studio project and choose Kaiso composition. Expand **LCI · Security records and policy reference** to browse the bundled specification. Choose object_types or enums for the original documentation and validation metadata. For editable records select an LCI operation in the node library. In code, type `.lciNetworkDevice(` on a project or scene, then `role: .` for choices. Click a case or use F1 for documentation. To change an existing record, supply the same ID. A new record requires all inherited and local required fields. Kaiso supplies type and schema_version.

For a project containing the supplied example router, this edit creates a new scene value.

```swift
let revised = scene.lciNetworkDevice(id: "rtr-edge-01", role: .switch)
```

Preview before applying. An edit changes a local record only. It never reconfigures a device. The source file in schemas is preserved verbatim. The registry is pinned by version and digest. The lciSchema operation returns the full registry. lciValidate checks a record. Its result describes structural and selected semantic validity, never real-world verification.

LOM stores records in the versioned lci.records collection, indexes embedded structs, and resolves typed references inside the same collection. External references can remain unresolved. Methods and named relations are documented descriptors. No permissions, execution authority or live network capabilities are granted by the registry. The two automatic suggestions for unassigned devices are local. Other discovery predicates and validation rules written in prose remain reference material unless explicitly implemented. Profile review reports unbound template parameters. Owners must supply their own policy.

## Offline acceptance

From studio-desktop with Python and Node available, run the following. The independent Draft 2020-12 comparison uses Python jsonschema. The runtime only uses the standard library for the bundled schema subset.

```sh
export PYTHONPATH=.
python3 test/lci-integration.py
python3 test/lci-procedures.py
python3 test/catalog-parity.py
python3 test/kaiso-options.py
node test/kaiso-help.mjs
```

The procedural suite checks its IDs against the 52 supplied definitions before running. It uses synthetic state, an in-memory journal, test keys for HMAC integrity checks and local callbacks for preflight and restore. Rollback failure takes the human escalation branch. The journal head is process-local. Replay checks a deterministic local decision. These checks establish fixture behavior, not production identity, signature infrastructure, cross-tenant isolation, persistent audit security or live remediation. The negative corpus targets the supplied .strict wrappers. Closing each parent schema separately would break subclass fields.
