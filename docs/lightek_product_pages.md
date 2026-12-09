# Lightek product pages

The Media site links to **Studio** and the Lightek PWA links to **Products**. Both open
`/lightek/products/studio.html`. The Studio, Intelligence, University, Workspace,
and Design System pages share assets and sample state under that directory.

Run `python3 -m http.server 8080 --directory public` from the repository root.
Open `http://localhost:8080/lightek/products/studio.html`, or try one of these paths:

- `/lightek/products/intelligence.html?stage=cad`
- `/lightek/products/workspace.html?track=motion_timing&lab=LAB-MOT-201-04`
- `/lightek/products/workspace.html?candidate=engine_li_001&view=ledger`

All interactions use local sample data and the `lightek.products.demo.v1` storage
key. **Reset Demo State** resets the sample records in this browser. Credential
verification uses Web Crypto SHA-256 on HTTPS or localhost. The workspace
exports a demo transcript for the selected candidate. Real assessments, evidence,
and signed credentials use the authenticated [University integration](lightek_university.md).

To embed the preview in a Studio webview, keep the files together and serve the
directory on an origin where storage and Web Crypto are available. The PWA
precaches the pages and assets and matches offline product navigation by pathname
so query parameters remain available to the page.

Run `node test/javascript/lightek_product_pages_browser_test.cjs` with Playwright
Chromium installed. Set `LTK_CHROMIUM` to use a specific Chromium executable.
