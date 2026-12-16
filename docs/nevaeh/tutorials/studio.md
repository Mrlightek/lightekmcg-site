# Studio and Blender from Nevaeh

Studio's existing native capabilities remain the authoring API. Ubuntu installation and Studio scene authoring are different stages.

## Check what is connected

```text
/capabilities
/describe studio.workspace.blender.runtime.status
studio.workspace.blender.runtime.status
studio.workspace.assets.list
```

Your account must have access to the application and its Studio surface. When multiple applications are available without a host mapping, supply the authorized site_id. These read operations report runtime/library availability; they do not create or publish a scene.

## Create a project

Administrators can use:

```text
create a Studio project called Opening Night
```

This queues the existing structured worker/ticket pipeline. Inspect the receipt and ticket acceptance evidence. Then open the project in Studio to obtain its scene IDs and author the scene.

## Use scene operations

Open the exact capability reference for Blender authoring, scene objects, assets, timeline, render and publishing. Replace scene/project/asset IDs with your own. Where an input schema is not published, the Guide flags that gap and provides implementation hints plus the installed Studio manuals; it does not invent executable payloads.

Scene saving uses scene_id, the current lock_version, and a workspace object. Re-read a scene after a stale-edit error. Importing an asset, rendering, publishing and going live are separate operations with their own receipts and permissions. Never infer a published stream from an asset-import receipt.

## Run the desktop Blender add-on

The desktop bridge is available to the Rails development super admin on the workstation running Blender. The current companion targets Lightek Shot Tools **3.4.3** and connects to one Blender window at a time. The two programs communicate through a private directory in the same OS account.

1. From the Lightek Rails repository, run `python3 blender/package_nevaeh_bridge.py` to create the companion ZIP.
2. In Blender 3.6, install and enable **Lightek Nevaeh Bridge** from **Edit → Preferences → Add-ons → Install**. Keep **Lightek Shot Tools** enabled.
3. Open the project you want to work on. In the 3D Viewport press **N**, open the **Nevaeh** tab, and click **Connect This Window**. The connection ends when you open another file.
4. Use the exact tool name or its identifier in Nevaeh. Use the original Lightek panels to set up scene options and select the intended objects. Blender opens its own dialog for file selection and settings when the tool requires one.

```text
/blender tools camera
/blender tools portrait_studio
Blender: Build Set or Prop
/blender run world_earth_gravity
```

**Run Tool** runs the oldest pending request in the connected window. **Run Supported Scene Edits Automatically** lets reviewed actions such as camera cuts and lighting run directly. For area-specific tools such as **Trace a Layer**, run the request from the **Nevaeh** tab in the corresponding editor. Tools use the connected scene's current selection and settings. Optional JSON after an operator name sets its scalar operator properties, for example `/blender run studio_build_character {"return_to_viewport":true}`. Set file paths through Blender's controls.

For Photo to Portrait Rig, start with `/blender run portrait_import {"role":"PHOTO"}`, then choose your JPG or PNG in Blender. Use `/blender run portrait_generate` if the local artwork engine is configured, or `/blender run portrait_import {"role":"ART"}` to load approved artwork. Open the canvas with `/blender run portrait_canvas`, then use `/blender run portrait_mark {"kind":"MOUTH"}` from the Image Editor’s **Nevaeh** tab and click the four landmarks. Use `/blender run portrait_mark {"kind":"OUTLINE"}` if you need to trace a silhouette. Finish with `/blender run portrait_build`.

For local artwork, run `/blender run artwork_setup` once, then wait for **Artwork Engine** in Blender to show that setup is ready. Send `/blender run portrait_generate {"mode":"TEXT","prompt":"A player dribbling a basketball on an outdoor court"}` to start generating a still image. Use `/blender run portrait_auto_trace` on suitable portrait artwork to generate an outline and lip guides. Check the progress of these background jobs in **Photo to Portrait Rig**.

In 3.4.3, `/blender run build_illustrated_actor` uses the base and actor name in **Illustrated Character Builder**. `/blender run build_animated_short` creates the editable illustrated **One More Roll** scene. Pass `{"illustrated":false}` to build its 3D blocking version. To finish an existing weighted 3D character, select its mesh and skin material slot in **Cinematic Character**, then use `/blender run apply_cinematic_character`. The tool uses the settings you choose in that panel.

A receipt reports **finished** only after Blender returns `FINISHED`. A file picker, modal tool, or background job that hands control back to Blender is reported as **opened**. Complete or track it in Blender. Inspect the project's result before retrying any interrupted action. Save changes through Blender.

`/blender preview` continues to use the separate headless MP4 preview in the drawer. Use `/blender run render_preview` to invoke **Render Preview MP4** on the connected desktop project.

## Workers and watchers

Delegate a configured production worker with `/delegate muse /run WORKER_ID`. A watcher can trigger a reviewed worker when a source changes, using response command and a structured run command. Existing structured workflow sections define dependencies and output references.

See the installed Studio manuals in Software Library for the current Blender/runtime and broadcasting workflows.

## Conversational campaign production

Say `make me a funny tiktok campaign ad promoting Xyzzy service` in Operate to create a draft social campaign and an editable Studio motion graphics production with a private preview. See [Campaign producer](campaign_producer.md) for business facts, images, permissions, retries and the separate review/export/publishing steps.

## Multi-scene episode Director

The [Production Director](production_director.md) connects the existing long-form recipes, show bibles, native camera coverage, department blueprints and local synthetic dialogue into a conversational preparation workflow. Say `make a 22 minute comedy episode called Family Business` or use `/produce catalog`.
