# Studio intelligence registry

Open the saved Granny · Veranda concert project, open Kaiso composition and expand Nevaeh · Intelligence registry. Choose a capability or type Nevaeh. in the registry expression field. Run a single expression against the displayed saved revision. The normal production editor continues to accept composition functions.

    Nevaeh.production()
    Nevaeh.lmmi.vocal()
    Nevaeh.li.evidence()
    Nevaeh.lti.gcd(a: 1280, b: 720)

Through the authenticated Studio endpoint /api/nevaeh send a lom object with action intelligenceCatalog. For intelligenceRun include project, revision and either program or selector with arguments. Pin version to the catalog digest for repeatable calls. Use intelligenceHistory with project and revision for the latest 50 successful calls. Reload after editing.

Definitions are installed from trusted Python handlers. Dependencies are resolved and included in the version digest. Increment the definition version when behavior changes. Historical definitions and input and output fingerprints remain in LOM. No user code or SQL is executed. A saved render review is retained as technical evidence once per job. No automatic learning or release approval occurs.

LI reads its separate workflow store. LCI profile discovery is offline and the operations list preserves existing authorization requirements. LMMI bindings refer to the actual processors used during Studio rendering. LTI, LSI, LMI, LFI and LRSI expose bounded local calculations on supplied inputs. They have no access to remote accounts or promotion services. This catalog does not synchronize the Rails intelligence tables.

Run bash studio-desktop/test/lmmi-suite.sh to render both test productions and exercise the HTTP registry against the concert.
