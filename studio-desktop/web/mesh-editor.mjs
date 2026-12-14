import {buildNose,changeNoseParameter,fitNoseToTracing,noseFields,noseFormGroups,noseWithContour,upgradedNose,withNoseDetail} from './mesh-nose.mjs';
import {activateModelConfiguration,configurationPresets,modelingToolFields,presetModelParameters,
  storeModelConfiguration,trackModelConfiguration} from './mesh-configurations.mjs';
import {rebuildConfiguredTracing} from './mesh-trace-automation-editor.mjs';
import {traceSurfaceArtwork,traceSurfaceDefaults,traceSurfaceMapping} from './mesh-trace-surface.mjs';
import {paintTraceTriangle} from './mesh-trace-surface-preview.mjs';
import {detachTraceConstruction,editConstructionProfile,editConstructionSurface,refreshTraceConstruction} from './mesh-trace-construction.mjs';
import {planePoint} from './mesh-workplanes.mjs';
import {mountWorkplanes,workplaneMarkup} from './mesh-workplane-editor.mjs';
import {buildHead, changeHeadRing, defaultHeadRelationship, headDimensions, contourDimensions, headFrames, headRegions, headSurfaceControls, headWithContour, updateHeadRelationship, withHeadDetail} from './mesh-head.mjs';
import {contourKnot, contourRing, loftContours, sampleContour, smoothContour} from './mesh-contours.mjs';
import {appendPrimitive, createPrimitive, modelingPrimitives} from './mesh-primitives.mjs';
import {add, dot, edgeKey, meshBrush, meshEdges, meshEdit, meshTriangles, meshVertexNormals, normal, scale, sub, unit} from './mesh-topology.mjs';

const views = {
  Front: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  Side: [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  Left: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  Underside: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  Basal: [[1, 0, 0], [0, .5, Math.sqrt(3)/2], [0, -Math.sqrt(3)/2, .5]],
  Top: [[1, 0, 0], [0, 0, -1], [0, 1, 0]]
};
const width = 1000, height = 600;
const headFields = (rules,scope) => rules.map(([key,label,min,max,step]) => `
  <div class="mesh-head-field">
    <label>${label}<input type="range" min="${min}" max="${max}" step="${step}" data-head-range data-head-key="${key}" data-scope="${scope}"></label>
    <input aria-label="${label} value" type="number" min="${min}" max="${max}" step="${step}" data-head-number data-head-key="${key}" data-scope="${scope}">
  </div>`).join('');
const circle = (ctx, x, y, r) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
};
const barycentric = (p, [a, b, c]) => {
  const [u, v] = sub(b, a), [s, t] = sub(c, a), [x, y] = sub(p, a), det = u * t - v * s;
  if (Math.abs(det) < 1e-8) return null;
  const j = (x * t - y * s) / det, k = (u * y - v * x) / det;
  return j >= -1e-6 && k >= -1e-6 && j + k <= 1.000001 ? [1 - j - k, j, k] : null;
};

export function mountMeshEditor(root) {
  root.innerHTML = `
    <div class="mesh-card">
      <header><div><h2 id="mesh-title">Mesh Modeling</h2><span data-mesh-name></span></div>
        <button type="button" data-mesh="close">Done</button></header>
      <div class="mesh-bar">
        <label>Select <select data-mode><option value="vertex">Vertex</option><option value="edge">Edge</option><option value="face">Face</option><option value="curve">Contour</option></select></label>
        <label>View <select data-view><option>Front</option><option value="Side">Right profile</option><option value="Left">Left profile</option><option>Top</option><option>Underside</option><option>Basal</option><option value="Orbit">Perspective</option><option value="Paper">Work plane</option><optgroup label="Registered tracing sheets" data-trace-views hidden><option value="XY">XY · Frontal overlay</option><option value="YZ">YZ · Profile overlay</option><option value="XZ">XZ · Basal overlay</option></optgroup></select></label>
        <label>Shading <select data-shading><option>Solid</option><option>Wireframe</option><option>Matte</option></select></label>
        <label data-overlay-controls hidden>Mesh opacity <input aria-label="Overlay mesh opacity" type="range" min="0" max="100" value="48" data-overlay-opacity></label>
        <button type="button" data-mesh="fit">Fit view</button>
        <button type="button" data-mesh="undo">Undo</button><button type="button" data-mesh="redo">Redo</button>
        <span data-mesh-count></span>
      </div>
      <div class="mesh-body">
        <canvas width="${width}" height="${height}" tabindex="0" aria-label="Mesh modeling viewport"></canvas>
        <div class="mesh-tools">
          <details class="mesh-tool-group" data-model-config>
            <summary>Model configurations</summary>
            <div class="mesh-auto-actions">${configurationPresets.map(name=>
              `<button type="button" data-config-preset="${name}">${name}</button>`).join('')}</div>
            <label>Saved configuration <select data-config-selected></select></label>
            <button type="button" data-config-apply>Apply configuration</button>
            <label>Name <input type="text" maxlength="48" placeholder="Configuration name" data-config-name></label>
            <label>Inherit from <select data-config-parent></select></label>
            <button type="button" data-config-save>Save named configuration</button>
            <output data-config-status role="status"></output>
          </details>
          ${workplaneMarkup}
          <section data-head-panel hidden>
            <fieldset><legend>Head dimensions</legend>${headFields(headDimensions,'head')}</fieldset>
            <fieldset><legend>Contour dimensions and position</legend>
              <label>Region <select data-head-region>${headRegions.map((label,i)=>`<option value="${i}">${label}</option>`).join('')}</select></label>
              ${headFields(contourDimensions,'ring')}
            </fieldset>
            <details class="mesh-tool-group" data-structure-panel>
              <summary>Structural relationships</summary>
              <fieldset><legend>Head structure</legend>
                <label>Symmetry <select data-root-symmetry><option value="x">X plane</option><option value="z">Z plane</option><option value="xz">X and Z planes</option><option value="none">Off</option></select></label>
                <label>Transition rings <input type="number" min="0" max="3" step="1" data-transition-rings></label>
                <label><input type="checkbox" data-surface-asymmetry> Allow asymmetric mesh edits</label>
              </fieldset>
              <fieldset><legend>Selected contour</legend>
                <label>Follow <select data-relationship="neighbor"><option value="">Parent</option>${headRegions.map((label,i)=>`<option value="${i}">${label}</option>`).join('')}</select></label>
                <label>Anchor <select data-relationship="anchor"><option value="min">Lower</option><option value="center">Center</option><option value="max">Upper</option></select></label>
                <label><input type="checkbox" data-relationship="fixed"> Fixed dimensions and offsets</label>
                <label><input type="checkbox" data-relationship="asymmetric"> Allow asymmetry and skew</label>
                <div class="mesh-parameters">
                  <label>Minimum width<input type="number" min=".02" max="3" step=".01" data-relationship="minWidth"></label>
                  <label>Maximum width<input type="number" min=".02" max="3" step=".01" data-relationship="maxWidth"></label>
                  ${['X','Y','Z'].map((axis,i)=>`<label>Rotate ${axis} (°)<input type="number" min="-25" max="25" step="1" data-tilt="${i}"></label>`).join('')}
                </div>
                <output data-resolved-frame></output>
              </fieldset>
            </details>
            <fieldset><legend>Surface</legend>${headFields(headSurfaceControls,'head')}</fieldset>
          </section>
          <section data-nose-panel hidden>
            <fieldset><legend>Nose construction</legend>
              ${headFields(noseFields.filter(([key])=>!key.startsWith('form')),'nose').replaceAll('data-head-','data-nose-')}
              ${noseFormGroups.map(({label,fields})=>`<details><summary>${label} form</summary>
                ${headFields(fields,'nose').replaceAll('data-head-','data-nose-')}</details>`).join('')}
              <label><input type="checkbox" data-nose-flag="asymmetry"> Allow asymmetry</label>
              <label><input type="checkbox" data-nose-flag="local"> Refine under the tip and alae</label>
              <button type="button" data-mesh="nose-fit-tracing">Fit construction to tracing sheets</button>
            </fieldset>
          </section>
          <fieldset data-baked-only><legend>Primitives</legend>
            <label>Shape <select data-primitive>${Object.entries(modelingPrimitives).map(([id, spec]) =>
              `<option value="${id}">${spec.label}</option>`).join('')}</select></label>
            <div class="mesh-parameters">
              <label><span data-size-label>Width</span><input type="number" min=".01" max="24" step=".01" value="1" data-size></label>
              <label data-height-row>Height<input type="number" min=".01" max="24" step=".01" value="1" data-height></label>
              <label data-segments-row hidden>Segments<input type="number" min="3" max="64" value="24" data-segments></label>
              <label data-latitude-row hidden>Latitude segments<input type="number" min="2" max="48" value="12" data-latitude></label>
              <label>Subdivisions<input type="number" min="0" max="2" value="0" data-subdivisions></label>
            </div>
            <button type="button" data-mesh="primitive">Add at origin</button>
          </fieldset>
          <fieldset><legend>Construct</legend>
            <div class="mesh-inputs">${['X', 'Y', 'Z'].map((axis, i) => `<label>${axis}<input type="number" step=".01" data-axis="${i}" value="0"></label>`).join('')}</div>
            <button type="button" data-baked-only data-mesh="point">Add vertex at XYZ</button>
            <label data-baked-only><input type="checkbox" data-place> Place vertices on view plane</label>
            <button type="button" data-baked-only data-mesh="connect">Connect vertices</button><button type="button" data-baked-only data-mesh="face">Make face</button>
          </fieldset>
          <fieldset><legend>Edit selection</legend>
            <span class="mesh-note">XYZ offsets for Move and Extrude. Set vertex uses absolute coordinates.</span>
            <label>Axis <select data-constraint><option>Free</option><option>X</option><option>Y</option><option>Z</option></select></label>
            <div class="mesh-parameters">
              <label class="mesh-snap"><input type="checkbox" data-snap> Snap to grid</label>
              <label>Grid spacing<input type="number" min=".01" max="6" step=".01" value=".25" data-spacing></label>
            </div>
            <button type="button" data-mesh="select-all">Select all</button>
            <button type="button" data-mesh="set-vertex">Set vertex XYZ</button>
            <button type="button" data-mesh="move">Move</button><button type="button" data-baked-only data-mesh="extrude">Extrude</button>
            <button type="button" data-baked-only data-mesh="subdivide">Subdivide</button><button type="button" data-baked-only data-mesh="subdivide-all">Subdivide mesh</button>
            <button type="button" data-mesh="smooth">Smooth</button><button type="button" data-baked-only data-mesh="delete">Delete</button>
          </fieldset>
          <details class="mesh-tool-group" data-organic>
            <summary>Organic form tools</summary>
            <fieldset><legend>Scale and deform</legend>
              <div class="mesh-inputs">${['X', 'Y', 'Z'].map((axis, i) =>
                `<label>Scale ${axis}<input type="number" min=".01" max="10" step=".01" data-factor="${i}" value="1"></label>`).join('')}</div>
              <button type="button" data-mesh="scale">Scale selection</button>
              <button type="button" data-mesh="scale-all">Scale mesh</button>
              <label>Mirror <select data-mirror><option>Off</option><option>X</option><option>Y</option><option>Z</option></select></label>
              <label><input type="checkbox" data-proportional> Proportional editing</label>
              <label>Influence radius <input type="number" min=".01" max="12" step=".01" value=".35" data-influence></label>
              <label>Smoothing strength <input type="range" min="0" max="1" step=".05" value=".35" data-smoothing></label>
            </fieldset>
          </details>
          <details class="mesh-tool-group" data-contours>
            <summary>Bézier contours</summary>
            <fieldset><legend>Contour</legend>
              <div class="mesh-parameters" data-baked-only>
                <label>X radius<input type="number" min=".01" max="12" step=".01" value=".5" data-ring-x></label>
                <label>Z radius<input type="number" min=".01" max="12" step=".01" value=".5" data-ring-z></label>
              </div>
              <button type="button" data-baked-only data-mesh="curve-new">New empty contour</button>
              <button type="button" data-baked-only data-mesh="curve-ring">Add XZ ring at XYZ</button>
              <label>Active contour <select data-curve-active></select></label>
              <label data-baked-only><input type="checkbox" data-curve-closed> Closed</label>
              <button type="button" data-baked-only data-mesh="curve-remove">Delete contour</button>
              <button type="button" data-baked-only data-mesh="curve-add">Add knot at XYZ</button>
              <label>Knot <select data-curve-knot></select></label>
              <label>Control <select data-curve-part><option value="p">Knot</option><option value="in">In handle</option><option value="out">Out handle</option></select></label>
              <button type="button" data-mesh="curve-read">Read control XYZ</button>
              <button type="button" data-mesh="curve-set">Set control XYZ</button>
              <button type="button" data-baked-only data-mesh="curve-delete">Delete knot</button>
              <label>Handle tension <input type="range" min="0" max="2" step=".05" value="1" data-tension></label>
              <button type="button" data-mesh="curve-smooth">Smooth handles</button>
            </fieldset>
            <fieldset data-baked-only><legend>Loft in contour order</legend>
              <div class="mesh-parameters">
                <label>First contour<input type="number" min="1" max="24" value="1" data-loft-first></label>
                <label>Last contour<input type="number" min="1" max="24" placeholder="Last" data-loft-last></label>
                <label>Samples per contour<input type="number" min="4" max="64" value="24" data-loft-samples></label>
              </div>
              <label><input type="checkbox" data-loft-caps checked> Cap closed ends</label>
              <button type="button" data-mesh="loft">Build loft mesh</button>
            </fieldset>
          </details>
          <fieldset><legend>Sculpt</legend>
            <label>Brush <select data-brush><option value="">Off</option><option value="raise">Raise</option><option value="lower">Lower</option><option value="smooth">Smooth</option></select></label>
            <label>Radius <input aria-label="Brush radius" type="range" data-radius min=".04" max="2" step=".01" value=".55"></label>
            <label>Strength <input aria-label="Brush strength" type="range" data-strength min=".05" max="1" step=".05" value=".5"></label>
          </fieldset>
        </div>
      </div>
      <footer><span data-mesh-help>Shift-click to select multiple elements. Select vertices in order to make a face.</span>
        <span data-mesh-status role="status"></span></footer>
    </div>`;
  const get = selector => root.querySelector(selector);
  const canvas = get('canvas'), view = get('[data-view]');
  const display=canvas.getContext('2d'), overlayCanvas=document.createElement('canvas');
  overlayCanvas.width=width;overlayCanvas.height=height;
  const overlay=overlayCanvas.getContext('2d'),opacity=get('[data-overlay-opacity]');
  let ctx=display,viewingRegistration=false;
  const traceViews=get('[data-trace-views]');
  const tracingView=()=>paper.tracingView(view.value);
  const mode = get('[data-mode]'), brush = get('[data-brush]'), place = get('[data-place]');
  const axes = [...root.querySelectorAll('[data-axis]')];
  let mesh, save, finished, opener, selected, history, redo, center, zoom, basis, projected, triangles, edges;
  const primitive = get('[data-primitive]'), shading = get('[data-shading]'), constraint = get('[data-constraint]');
  const snap = get('[data-snap]'), spacing = get('[data-spacing]');
  const axis = () => ['X', 'Y', 'Z'].indexOf(constraint.value);
  const round = n => Math.round(n * 1e9) / 1e9;
  function gridStep() {
    const step = spacing.valueAsNumber;
    if (!Number.isFinite(step) || step < .01 || step > 6) throw new Error('Grid spacing must be from 0.01 to 6.');
    return step;
  }
  function snapped(p, enabled = () => true) {
    if (!snap.checked) return p;
    const step = gridStep();
    return p.map((n, i) => enabled(i) ? round(Math.round(n / step) * step) : n);
  }
  function updatePrimitive() {
    const spec = modelingPrimitives[primitive.value];
    get('[data-size-label]').textContent = spec.dimensions[0];
    get('[data-height-row]').hidden = spec.dimensions.length < 2;
    get('[data-segments-row]').hidden = !spec.radial;
    get('[data-latitude-row]').hidden = !spec.latitude;
  }
  const headPanel = get('[data-head-panel]'), headRegion = get('[data-head-region]');
  let headChange, headFrame = 0;
  // Keep editor annotations while regenerating the parametric Head.
  function rebuildHead(spec,source=mesh) {
    const result=buildHead(spec);
    return {...source,...result};
  }
  function syncStructure() {
    if(!mesh.head)return;
    const spec=mesh.head, i=Number(headRegion.value), link=spec.rings[i].relationship??defaultHeadRelationship();
    get('[data-root-symmetry]').value=spec.structure?.symmetry??'none';
    get('[data-transition-rings]').value=spec.structure?.transitions??0;
    get('[data-surface-asymmetry]').checked=!!spec.structure?.surfaceAsymmetry;
    headPanel.querySelectorAll('[data-relationship]').forEach(control=>{
      const key=control.dataset.relationship;
      if(control.type==='checkbox')control.checked=!!link[key];
      else control.value=link[key]??'';
    });
    headPanel.querySelectorAll('[data-tilt]').forEach(control=>{control.value=link.tilt[Number(control.dataset.tilt)];});
    const follow=get('[data-relationship="neighbor"]');
    [...follow.options].forEach(option=>{option.disabled=option.value===String(i);});
    const frame=headFrames(spec)[i], format=n=>Number(n.toFixed(3));
    get('[data-resolved-frame]').textContent='Resolved XYZ '+frame.center.map(format).join(', ')+
      ' · width '+format(frame.dimensions[0])+' · depth '+format(frame.dimensions[2]);
  }
  function changeStructure(input) {
    const {value,checked,valueAsNumber}=input;
    commitHeadInput();
    const previous=mesh, spec=mesh.head, i=Number(headRegion.value);
    const structure=spec.structure??{symmetry:'none',transitions:0};
    try {
      let next;
      if(input.matches('[data-root-symmetry],[data-transition-rings],[data-surface-asymmetry]')){
        const updated=input.matches('[data-root-symmetry]')?{symmetry:value}:
          input.matches('[data-surface-asymmetry]')?{surfaceAsymmetry:checked}:{transitions:valueAsNumber};
        next={...spec,structure:{...structure,...updated}};
      } else {
        const key=input.dataset.relationship, link=spec.rings[i].relationship??defaultHeadRelationship();
        if(input.matches('[data-tilt]')){
          next=updateHeadRelationship(spec,i,{tilt:link.tilt.map((n,j)=>j===Number(input.dataset.tilt)?valueAsNumber:n)});
        } else {
          const setting=input.type==='checkbox'?checked:key==='anchor'?value:
            key==='neighbor'?(value===''?undefined:Number(value)):valueAsNumber;
          next=updateHeadRelationship(spec,i,{[key]:setting});
        }
      }
      replace(rebuildHead(next),true);remember(previous);
      if(previous.points.length!==mesh.points.length)selected=[];
      status(''); paint();
    } catch(error) { status(error.message); }
    syncHead();
  }
  const nosePanel=get('[data-nose-panel]');
  function syncNose(){
    nosePanel.hidden=!mesh.nose;
    if(!mesh.nose)return;
    const spec=upgradedNose(mesh.nose);
    nosePanel.querySelectorAll('[data-nose-key],[data-nose-flag]').forEach(input=>{
      const key=input.dataset.noseKey??input.dataset.noseFlag;
      if(input.type==='checkbox')input.checked=spec[key];
      else{
        input.value=spec[key];
        input.disabled=mesh.nose.asymmetry?key.startsWith('nostril')&&key!=='nostrilSweep':/^(left|right|offset)/.test(key);
      }
    });
  }
  nosePanel.addEventListener('change',event=>{
    const input=event.target,key=input.dataset.noseKey??input.dataset.noseFlag;
    if(!mesh.nose||!key)return;
    const before=mesh,value=input.type==='checkbox'?input.checked:input.valueAsNumber;
    try{
      replace(buildNose(changeNoseParameter(mesh.nose,key,value),mesh),true);
      remember(before);selected=[];syncCurves();status('');paint();
    }catch(error){status(error.message);}
    syncNose();
  });
  function syncHead() {
    headPanel.hidden = !mesh.head;
    root.classList.toggle('mesh-parametric',!!(mesh.head||mesh.nose));
    syncNose();
    if (!mesh.head) return;
    headPanel.querySelectorAll('[data-head-key]').forEach(input => {
      const source = input.dataset.scope === 'ring' ? mesh.head.rings[Number(headRegion.value)] : mesh.head;
      input.value = source[input.dataset.headKey];
    });
    syncStructure();
  }
  function applyHeadInput() {
    cancelAnimationFrame(headFrame); headFrame = 0;
    if (!headChange?.pending) return;
    const {pending:input} = headChange;
    headChange.pending = null;
    const value = input.valueAsNumber, key = input.dataset.headKey;
    const spec = mesh.head, index = headChange.region;
    if (!Number.isFinite(value)) { status('Enter a numeric value.'); return; }
    const ring = input.dataset.scope === 'ring';
    const previous = ring ? spec.rings[index][key] : spec[key];
    if (previous === value) { status(''); return; }
    try {
      const next = ring ? changeHeadRing(spec,index,key,value) :
        {...spec,[key]:value};
      replace(rebuildHead(next),false);
      if (key === 'samples' || key === 'subdivisions') selected = [];
      const mate = [...headPanel.querySelectorAll('[data-head-key]')]
        .find(other=>other!==input && other.dataset.headKey===key && other.dataset.scope===input.dataset.scope);
      mate.value = value;
      syncStructure(); status(''); paint();
    } catch (error) { status(error.message); }
  }
  function commitHeadInput() {
    if (!headChange) return;
    applyHeadInput();
    const before = headChange.before;
    headChange = null;
    if (before !== mesh) { replace(mesh,true); remember(before); paint(); }
    syncHead();
  }
  headPanel.addEventListener('input',event => {
    const input = event.target;
    if (!input.matches('[data-head-key]')) return;
    if (headChange && headChange.input !== input) {
      const value = input.value;
      commitHeadInput();
      input.value = value;
    }
    headChange ??= {before:mesh,input,region:Number(headRegion.value)};
    headChange.pending = input;
    if (!headFrame) headFrame = requestAnimationFrame(applyHeadInput);
  });
  headPanel.addEventListener('change',event => {
    if (event.target === headRegion) {
      commitHeadInput();
      activeCurve = Number(headRegion.value);
      activeKnot = 0; syncCurves(); syncHead(); paint();
    } else if (event.target.matches('[data-head-key]')) commitHeadInput();
    else if (event.target.matches('[data-root-symmetry],[data-transition-rings],[data-surface-asymmetry],[data-relationship],[data-tilt]')) {
      changeStructure(event.target);
    }
  });
  const contourPanel = get('[data-contours]'), curveMenu = get('[data-curve-active]');
  const knotMenu = get('[data-curve-knot]'), partMenu = get('[data-curve-part]');
  let activeCurve = 0, activeKnot = 0;
  const contours = () => mesh.curves ?? [];
  const curve = () => contours()[activeCurve];
  const knot = () => curve()?.knots[activeKnot];
  const factors = () => [...root.querySelectorAll('[data-factor]')].map(input => input.valueAsNumber);
  function editOptions() {
    const proportional = get('[data-proportional]').checked;
    const radius = proportional ? get('[data-influence]').valueAsNumber : 0;
    if (proportional && (!Number.isFinite(radius) || radius < .01 || radius > 12)) {
      throw new Error('Influence radius must be from 0.01 to 12.');
    }
    return {radius, mirror: ['X', 'Y', 'Z'].indexOf(get('[data-mirror]').value),
      strength: get('[data-smoothing]').valueAsNumber};
  }
  function syncCurves() {
    const list = contours();
    activeCurve = Math.min(activeCurve, Math.max(0, list.length - 1));
    const count = curve()?.knots.length ?? 0;
    activeKnot = Math.min(activeKnot, Math.max(0, count - 1));
    curveMenu.replaceChildren(...list.map((_, i) => new Option(mesh.head ? headRegions[i] : 'Contour ' + (i + 1), i)));
    knotMenu.replaceChildren(...Array.from({length:count}, (_, i) => new Option('Knot ' + (i + 1), i)));
    curveMenu.value = String(activeCurve);
    if (mesh.head && headRegion.value !== String(activeCurve)) {
      headRegion.value = String(activeCurve);
      syncHead();
    }
    knotMenu.value = String(activeKnot);
    get('[data-curve-closed]').checked = curve()?.closed ?? false;
    get('[data-curve-closed]').disabled = !curve();
  }
  function applyControl(source, index, id, part, xyz) {
    const list = [...source.curves], current = list[index], knots = [...current.knots], original = knots[id];
    if (part === 'p') {
      const delta = sub(xyz, original.p);
      knots[id] = {p: xyz, in: add(original.in, delta), out: add(original.out, delta)};
    } else knots[id] = {...original, [part]:xyz};
    list[index] = {...current, knots};
    if(current.constructionProfile!==undefined)return editConstructionProfile(source,current.constructionProfile,list[index]);
    return source.head ? rebuildHead(headWithContour(source.head,index,list[index]),source) :
      source.nose ? noseWithContour(source,index,list[index]) : {...source,curves:list};
  }
  function curveCommand(operation) {
    if ((mesh.head||mesh.nose) && !['curve-set','curve-read','curve-smooth'].includes(operation)) {
      throw new Error('Use Duplicate as Mesh to change the contour structure.');
    }
    const previous = mesh, list = [...contours()], current = curve(), control = knot();
    if(mesh.construction&&(operation==='loft'||(current?.constructionProfile!==undefined&&
        !['curve-read','curve-set','curve-new','curve-ring','curve-smooth'].includes(operation))))
      throw new Error('Use the construction controls to change linked topology, or detach the construction.');
    const values = axes.map(input => input.valueAsNumber);
    if (['curve-ring', 'curve-add', 'curve-set'].includes(operation) && !values.every(Number.isFinite)) {
      throw new Error('Enter a number for each XYZ coordinate.');
    }
    if (operation === 'loft') {
      const first = get('[data-loft-first]').valueAsNumber;
      const lastInput = get('[data-loft-last]');
      const last = lastInput.value === '' ? list.length : lastInput.valueAsNumber;
      if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last > list.length || last <= first) {
        throw new Error('Choose first and last contours in ascending order.');
      }
      replace(loftContours(mesh, list.slice(first - 1, last), get('[data-loft-samples]').valueAsNumber,
        get('[data-loft-caps]').checked), true);
      mode.value = 'face'; selected = [];
    } else if (operation === 'curve-new' || operation === 'curve-ring') {
      const next = operation === 'curve-new' ? {closed:false, knots:[]} :
        contourRing(snapped(values), get('[data-ring-x]').valueAsNumber, get('[data-ring-z]').valueAsNumber);
      list.push(next);
      replace({...mesh, curves:list}, true);
      activeCurve = list.length - 1; activeKnot = 0; partMenu.value = 'p';
    } else {
      if (!current) throw new Error('Add a contour first.');
      if (['curve-set', 'curve-delete', 'curve-read'].includes(operation) && !control) throw new Error('Add a knot first.');
      if (operation === 'curve-read') {
        control[partMenu.value].forEach((n, i) => { axes[i].value = round(n); });
        return;
      }
      if (operation === 'curve-set') {
        replace(applyControl(mesh, activeCurve, activeKnot, partMenu.value, snapped(values)), true);
      } else {
        if (operation === 'curve-remove') list.splice(activeCurve, 1);
        if (operation === 'curve-add') {
          list[activeCurve] = {...current, knots:[...current.knots, contourKnot(snapped(values))]};
        }
        if (operation === 'curve-delete') list[activeCurve] = {...current, knots:current.knots.filter((_, i) => i !== activeKnot)};
        if (operation === 'curve-closed') list[activeCurve] = {...current, closed:get('[data-curve-closed]').checked};
        if (operation === 'curve-smooth') list[activeCurve] = smoothContour(current, get('[data-tension]').valueAsNumber);
        replace(mesh.head ? rebuildHead(headWithContour(mesh.head,activeCurve,list[activeCurve])) :
          mesh.nose ? noseWithContour(mesh,activeCurve,list[activeCurve]) :
          current.constructionProfile!==undefined ? editConstructionProfile(mesh,current.constructionProfile,list[activeCurve]) :
          {...mesh,curves:list}, true);
        if (operation === 'curve-add') { activeKnot = current.knots.length; partMenu.value = 'p'; }
      }
    }
    if (operation !== 'loft') {
      mode.value = 'curve'; place.checked = false; brush.value = ''; selected = []; contourPanel.open = true;
    }
    syncCurves();
    remember(previous);
    if (['curve-ring', 'loft'].includes(operation)) fit();
  }
  let gesture, hover, yaw, pitch, cameraDistance;
  const perspective = () => view.value === 'Orbit';
  const projectionScale = depth => perspective() ? cameraDistance / Math.max(cameraDistance * .05, cameraDistance - depth) : 1;
  const status = message => { get('[data-mesh-status]').textContent = message; };
  const screen = point => {
    const delta = sub(point, center);
    const depth = dot(delta, basis[2]), size = projectionScale(depth) * zoom;
    return [width / 2 + dot(delta, basis[0]) * size, height / 2 - dot(delta, basis[1]) * size, depth];
  };
  function fit() {
    const registered=tracingView();
    if(registered?.image){
      const {frame,image}=registered;
      center=planePoint(frame,image.u,image.v);
      zoom=Math.min((width-130)/image.width,(height-100)/(image.width/image.aspect));
      return;
    }
    const points = mode.value === 'curve' ? [...mesh.points, ...contours().flatMap(c => c.knots.map(k => k.p))] : mesh.points;
    if (!points.length) {
      center = [0, 0, 0];
      zoom = 245;
      cameraDistance = 4;
      return;
    }
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of points) p.forEach((n, i) => { min[i] = Math.min(min[i], n); max[i] = Math.max(max[i], n); });
    center = scale(add(min, max), .5);
    const extent = Math.max(.8, Math.hypot(...sub(max, min)));
    zoom = Math.min(550, 420 / extent);
    cameraDistance = extent * 2.3;
  }

  function paint() {
    const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch);
    const registered=tracingView();
    for(const option of traceViews.children)option.disabled=!paper.tracingView(option.value);
    traceViews.hidden=[...traceViews.children].every(option=>option.disabled);
    viewingRegistration=!!registered;
    get('[data-overlay-controls]').hidden=!registered;
    const working=registered?.frame??(view.value==='Paper'?paper.workingFrame():null);
    basis=working?[working.right,working.up,working.normal]:
      view.value==='Paper'?views.Front:views[view.value]??[[ca,0,-sa],[-sa*sb,cb,-ca*sb],[sa*cb,sb,ca*cb]];
    projected = mesh.points.map(screen);
    edges = meshEdges(mesh);
    const matte=shading.value==='Matte'||!!registered&&shading.value!=='Wireframe',normals=matte?meshVertexNormals(mesh):null;
    triangles = meshTriangles(mesh).map((part,i) => ({
      index:i,
      ...part, xy: part.ids.map(id => projected[id]),
      depth: part.ids.reduce((z, id) => z + projected[id][2] / 3, 0),
      bounds: [0, 1].map(axis => {
        const values = part.ids.map(id => projected[id][axis]);
        return [Math.min(...values) - 1e-6, Math.max(...values) + 1e-6];
      })
    })).sort((a, b) => a.depth - b.depth);
    ctx.fillStyle = '#15191f';
    ctx.fillRect(0, 0, width, height);
    const planeView={center,zoom,distance:cameraDistance,perspective:perspective(),registered:view.value};
    if(registered){
      paper.draw(ctx,screen,planeView);
      overlay.clearRect(0,0,width,height);
      ctx=overlay;
    }else if(!matte&&!paper.draw(ctx,screen,{...planeView,registered:null}))drawGrid();
    const wire = shading.value === 'Wireframe';
    const light = unit(add(scale(basis[2],matte?.78:1), add(scale(basis[1], .8), scale(basis[0], -.5))));
    const mapping=wire||matte?null:traceSurfaceMapping(mesh);
    const atlas=mapping?traceSurfaceArtwork(mapping):null;
    const artwork=atlas?.preview??atlas;
    for (const {face, ids, xy,index} of triangles) {
      if (wire && !(mode.value === 'face' && selected.includes(face))) continue;
      const i=index*9;
      const direction=matte?unit([0,1,2].map(axis=>normals[i+axis]+normals[i+axis+3]+normals[i+axis+6])):normal(mesh,ids);
      const shade=Math.max(0,dot(direction,light));
      const value=32+Math.round(115*shade);
      const gray=49+Math.round(158*shade);
      ctx.fillStyle = matte?`rgb(${gray},${gray},${gray})`:mode.value === 'face' && selected.includes(face) ? '#916638' : `rgb(${value},${value + 13},${value + 22})`;
      ctx.beginPath();
      ctx.moveTo(...xy[0].slice(0, 2));
      ctx.lineTo(...xy[1].slice(0, 2));
      ctx.lineTo(...xy[2].slice(0, 2));
      ctx.closePath();
      if(artwork&&!(mode.value==='face'&&selected.includes(face))){
        // Fill beneath antialiased clip edges, then apply the registered atlas.
        const strength=mapping.style.light==='reference'?1:.37+.63*Math.max(0,dot(normal(mesh,ids),light));
        paintTraceTriangle(ctx,artwork,ids.map(i=>mapping.uv[i]),xy,strength);
        continue;
      }
      ctx.fill();
      if (!wire) {
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = .7; ctx.stroke();
      }
    }
    const loose = new Set(mesh.edges.map(edgeKey));
    const depthCheck = !wire && triangles.length < (mesh.head ? 700 : 1500);
    if(!matte)edges.forEach(([a, b], index) => {
      const p = projected[a], q = projected[b], middle = scale(add(p, q), .5);
      const occluded = depthCheck && (surfaceAt(middle)?.depth ?? -Infinity) > middle[2] + .004;
      const active = mode.value === 'edge' && selected.includes(index);
      if(artwork&&mode.value!=='edge'&&!loose.has(edgeKey([a,b])))return;
      ctx.strokeStyle = active ? '#ffc080' : wire ? '#a5c9db' : occluded ? '#a7c1d021' : loose.has(edgeKey([a, b])) ? '#8dc4d8' : '#9bb5c87d';
      ctx.lineWidth = active ? 4 : wire ? 2.2 : 1.5;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
    });
    if(registered){
      ctx=display;
      ctx.save();
      ctx.globalAlpha=opacity.valueAsNumber/100;
      ctx.drawImage(overlayCanvas,0,0);
      ctx.restore();
      paper.draw(ctx,screen,{...planeView,outlinesOnly:true});
      if(view.value===(mesh.nose?.profile?.rimView==='front'?'XY':'XZ')&&opacity.valueAsNumber){
        ctx.save();
        ctx.setLineDash([5,3]);ctx.strokeStyle='#8ef1ee';ctx.lineWidth=1.75;
        for(const inlet of mesh.noseInlets??[]){
          if(!inlet.rim?.length||!inlet.rim.every(id=>projected[id]))continue;
          ctx.beginPath();
          inlet.rim.forEach((id,i)=>{
            const [x,y]=projected[id];
            if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
          });
          ctx.closePath();ctx.stroke();
        }
        ctx.restore();
      }
    }
    if (!registered&&!matte&&mode.value === 'vertex') projected.forEach(([x, y, z], id) => {
      const occluded = depthCheck && (surfaceAt([x, y])?.depth ?? -Infinity) > z + .004;
      const active = selected.includes(id);
      if (occluded && !active) return;
      ctx.fillStyle = active ? '#ffc080' : '#c9e4ea';
      circle(ctx, x, y, active ? 5 : 3); ctx.fill();
      if (active) {
        ctx.font = '15px system-ui'; ctx.fillText(String(id + 1), x + 9, y - 8);
      }
    });
    if (!registered&&!matte&&mode.value === 'curve') drawContours();
    if(!matte)paper.cursor(ctx,screen);
    if (!matte&&hover && brush.value) {
      ctx.strokeStyle = '#ffc080'; ctx.lineWidth = 1.5;
      circle(ctx, ...hover, Number(get('[data-radius]').value) * zoom * projectionScale(surfaceAt(hover)?.depth ?? 0)); ctx.stroke();
    }
    ctx.fillStyle = '#bbd0dd'; ctx.font = '15px system-ui';
    ctx.fillText(registered?view.value+' · Amber trace · Gray mesh'+(view.value===(mesh.nose?.profile?.rimView==='front'?'XY':'XZ')?' · Cyan opening rims':''):
      (perspective() ? 'Perspective · right-drag to orbit' : view.value) + ' · ' + shading.value, 18, 30);
    const vertex = mode.value === 'vertex' && selected.length === 1 ? mesh.points[selected[0]] : null;
    get('[data-mesh-count]').textContent = mesh.points.length + ' vertices · ' + edges.length + ' edges · ' + mesh.faces.length + ' faces' +
      (mode.value === 'curve' ? ' · ' + contours().length + ' contours' : '') +
      (vertex ? ' · XYZ ' + vertex.map(n => round(n)).join(', ') :
        selected.length ? ' · ' + selected.length + ' selected' : '');
    get('[data-mesh=undo]').disabled = !history.length;
    get('[data-mesh=redo]').disabled = !redo.length;
  }

  function drawContours() {
    const line = (a, b) => {
      ctx.beginPath(); ctx.moveTo(...screen(a).slice(0, 2)); ctx.lineTo(...screen(b).slice(0, 2)); ctx.stroke();
    };
    contours().forEach((shape, index) => {
      if (shape.knots.length > 1) {
        const count = shape.knots.length * 12;
        ctx.beginPath();
        for (let i = 0; i <= count; i++) {
          const [x,y] = screen(sampleContour(shape, i / count));
          if (i) ctx.lineTo(x,y); else ctx.moveTo(x,y);
        }
        ctx.strokeStyle = index === activeCurve ? '#80e9e2' : '#5797a7';
        ctx.lineWidth = index === activeCurve ? 3 : 2;
        ctx.stroke();
      }
      for (const [i, point] of shape.knots.entries()) {
        const highlight = index === activeCurve && i === activeKnot;
        if (highlight) {
          ctx.strokeStyle = '#f0bd80'; ctx.lineWidth = 1;
          line(point.p, point.in); line(point.p, point.out);
        }
        for (const part of highlight ? ['p','in','out'] : ['p']) {
          const [x,y] = screen(point[part]);
          ctx.fillStyle = highlight && part === partMenu.value ? '#ffc080' : '#b9e8ed';
          if (part === 'p') ctx.fillRect(x-4,y-4,8,8);
          else { circle(ctx,x,y,4); ctx.fill(); }
        }
      }
    });
  }

  function pickControl(position) {
    let nearest;
    for (const [index, shape] of contours().entries()) {
      for (const [id, point] of shape.knots.entries()) {
        const parts = index === activeCurve && id === activeKnot ? ['p','in','out'] : ['p'];
        parts.forEach(part => {
          const [x,y] = screen(point[part]);
          const distance = Math.hypot(x-position[0], y-position[1]);
          if (distance <= 13 && (!nearest || distance < nearest.distance)) {
            nearest = {index,id,part,distance,anchor:point[part]};
          }
        });
      }
    }
    return nearest;
  }

  function drawGrid() {
    let step = .25;
    if (snap.checked && spacing.validity.valid && spacing.value !== '') step = spacing.valueAsNumber;
    const gridCenter = perspective() ? [center[0], 0, center[2]] :
      sub(center, scale(basis[2], dot(center, basis[2])));
    const [right, up] = perspective() ? [views.Top[0], views.Top[1]] : basis;
    const extent = Math.min(perspective() ? cameraDistance / 2 : Infinity, width / zoom);
    // Draw only every nth line when zoomed out. The underlying snap spacing stays exact.
    const majorStep = step * Math.max(1, Math.ceil(12 / (step * zoom)));
    const lines = (along, across) => {
      const middle = dot(gridCenter, across), first = Math.floor((middle - extent) / majorStep);
      for (let i = first; i * majorStep <= middle + extent; i++) {
        const p = add(gridCenter, scale(across, i * majorStep - middle));
        const a = screen(add(p, scale(along, -extent))), b = screen(add(p, scale(along, extent)));
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      }
    };
    ctx.lineWidth = 1; ctx.strokeStyle = '#28333d'; ctx.beginPath();
    lines(right, up); lines(up, right); ctx.stroke();
  }

  function surfaceAt(xy) {
    let hit;
    for (const triangle of triangles) {
      if (triangle.bounds.some(([min, max], axis) => xy[axis] < min || xy[axis] > max)) continue;
      const weights = barycentric(xy, triangle.xy);
      if (!weights) continue;
      const world = weights.map((weight, i) => weight / projectionScale(triangle.xy[i][2]));
      const total = world.reduce((sum, weight) => sum + weight, 0);
      const corrected = world.map(weight => weight / total);
      const depth = corrected.reduce((sum, weight, i) => sum + weight * triangle.xy[i][2], 0);
      if (!hit || depth > hit.depth) hit = {face: triangle.face, ids: triangle.ids, weights: corrected, depth};
    }
    return hit;
  }

  function pick(p) {
    if (mode.value === 'face') return surfaceAt(p)?.face;
    const candidates = mode.value === 'vertex' ? projected.map((_, id) => [id]) : edges;
    let best;
    for (const [id, [a, b]] of candidates.entries()) {
      const start = projected[a], end = projected[b] ?? start, delta = sub(end, start);
      const norm = delta[0] ** 2 + delta[1] ** 2;
      const amount = norm ? Math.max(0, Math.min(1, dot(sub(p, start), delta.slice(0, 2)) / norm)) : 0;
      const [x, y] = add(start, scale(delta, amount));
      const endWeight = amount / projectionScale(end[2]), startWeight = (1 - amount) / projectionScale(start[2]);
      const depth = (start[2] * startWeight + end[2] * endWeight) / (startWeight + endWeight);
      const distance = Math.hypot(p[0] - x, p[1] - y);
      if (distance > 13 || (best && distance > best.distance + 1) ||
          (shading.value === 'Solid' && (surfaceAt([x, y])?.depth ?? -Infinity) > depth + .006)) continue;
      if (!best || distance < best.distance - 1 || depth > best.depth) best = {id, depth, distance};
    }
    return best?.id;
  }

  function remember(previous) {
    history.push(previous);
    if (history.length > 24) history.shift();
    redo.length = 0;
  }
  function replace(next, committed) {
    next=trackModelConfiguration(mesh,refreshTraceConstruction(next,mesh));
    save(next, committed);
    mesh = next;
    syncConfiguration();
  }
  const configPanel=get('[data-model-config]');
  const configField=key=>configPanel.querySelector('[data-config-'+key+']');
  const configTool=key=>get('[data-'+key+']');
  let configList,configPending=false,configRequest=0,toolDefaults;
  const readModelingTools=()=>Object.fromEntries(modelingToolFields.map(key=>{
    const input=configTool(key);
    return [key,input.type==='checkbox'?input.checked:input.tagName==='SELECT'?input.value:input.valueAsNumber];
  }));
  function writeModelingTools(){
    toolDefaults??=readModelingTools();
    const values={...toolDefaults,...mesh.configurationTools};
    for(const key of modelingToolFields){
      const value=values[key];
      const input=configTool(key);
      if(input.type==='checkbox')input.checked=value;
      else if(input.tagName!=='SELECT'||[...input.options].some(option=>option.value===value))input.value=value;
    }
    updatePrimitive();
  }
  function syncConfiguration(){
    const current=mesh.configurations,active=current?.active;
    if(current!==configList||!configField('selected').options.length){
      const old=configField('selected').value;
      const entries=current?.entries??[];
      configField('selected').replaceChildren(new Option('Choose configuration',''),
        ...entries.map(item=>new Option(item.name,item.name)));
      configField('selected').value=active??(entries.some(item=>item.name===old)?old:'');
      const parent=configField('parent').value;
      configField('parent').replaceChildren(new Option('None',''),
        ...entries.map(item=>new Option(item.name,item.name)));
      configField('parent').value=entries.some(item=>item.name===parent)?parent:'';
      configList=current;
    }
    configField('status').textContent=configPending?'Updating model…':active?'Active: '+active:'';
    configPanel.querySelectorAll('button, input, select').forEach(control=>control.disabled=configPending);
    configField('apply').disabled=configPending||!configField('selected').value;
  }
  function configurationSnapshot(){
    const tools=readModelingTools();
    if(Object.values(tools).some(value=>typeof value==='number'&&!Number.isFinite(value)))
      throw new Error('Enter valid modeling tool values before saving.');
    return {...mesh,configurationTools:tools};
  }
  function configurationChanged(before){
    remember(before);
    selected=[];finishPaperChain();paper.clearMeasurement();syncCurves();syncHead();paper.sync();
    writeModelingTools();paint();
  }
  configField('selected').addEventListener('change',()=>{
    const name=configField('selected').value;
    const entry=mesh.configurations?.entries.find(item=>item.name===name);
    if(entry){
      configField('name').value=name;
      configField('parent').value=entry.parent??'';
    }
    syncConfiguration();
  });
  async function configure(button){
    if(configPending)return;
    const request=++configRequest;
    status('');
    try{
      commitHeadInput();finishGesture(false);
      const before=mesh;
      if(button===configField('save')){
        replace(storeModelConfiguration(configurationSnapshot(),configField('name').value.trim(),
          configField('parent').value||null),true);
        configurationChanged(before);
        return;
      }
      const preset=button.dataset.configPreset;
      const name=preset??configField('selected').value;
      if(!name)return;
      let source=mesh;
      if(preset&&!source.configurations?.entries.some(item=>item.name===name)){
        const snapshot=configurationSnapshot();
        source=storeModelConfiguration(snapshot,name,null,presetModelParameters(snapshot,name));
      }
      configPending=true;syncConfiguration();
      const next=await activateModelConfiguration(source,name,rebuildConfiguredTracing);
      if(request!==configRequest||root.hidden||mesh!==before)return;
      replace(next,true);
      configField('name').value=name;
      configField('parent').value=mesh.configurations.entries.find(item=>item.name===name).parent??'';
      configurationChanged(before);
    }catch(error){if(request===configRequest)status(error.message);}
    finally{if(request===configRequest){configPending=false;syncConfiguration();}}
  }
  configPanel.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(button)configure(button);
  });

  function replaceSurface(next, before, committed) {
    if (next !== before) replace(before.head ? withHeadDetail(before,next) :
      before.nose ? withNoseDetail(before,next) : before.construction ? editConstructionSurface(before,next) : next,committed);
  }
  function command(operation) {
    status('');
    try {
      commitHeadInput();
      if(operation==='nose-fit-tracing'){
        const before=mesh;
        replace(fitNoseToTracing(mesh),true);remember(before);selected=[];
        status(mesh.nose.profile?.rims?'Construction fitted from the registered tracing sheets.':
          'Dimensions measured from the frontal and side outlines.');syncHead();syncCurves();fit();paint();
        return;
      }
      const contourDelete=operation==='delete'&&mode.value==='curve';
      if(mesh.construction&&!contourDelete&&['primitive','point','connect','face','extrude','subdivide','subdivide-all','delete'].includes(operation))
        throw new Error('Use the construction controls to change linked topology, or detach the construction.');
      if ((mesh.head||mesh.nose) && ['primitive','point','connect','face','extrude','subdivide','subdivide-all','delete'].includes(operation)) {
        throw new Error('Use Duplicate as Mesh to change the topology.');
      }
      if (operation === 'close') {
        cancelAnimationFrame(paperFrame);paperFrame=0;
        finishGesture(false);
        root.hidden = true;
        finished();
        if (opener?.isConnected) opener.focus();
        return;
      }
      if (operation === 'fit') fit();
      else if (operation === 'select-all') {
        const list = {vertex:mesh.points, edge:edges, face:mesh.faces}[mode.value];
        if (!list) throw new Error('Choose Vertex, Edge or Face to select mesh elements.');
        selected = list.map((_, i) => i);
      }
      else if (operation.startsWith('curve-') || operation === 'loft' || (operation === 'delete' && mode.value === 'curve')) {
        curveCommand(operation === 'delete' ? 'curve-delete' : operation);
      }
      else if (operation === 'primitive') {
        const previous = mesh;
        const options = Object.fromEntries(['size', 'height', 'segments', 'latitude', 'subdivisions']
          .map(name => [name, get('[data-' + name + ']').valueAsNumber]));
        replace(appendPrimitive(mesh, createPrimitive(primitive.value, options)), true);
        remember(previous);
        selected = [];
        fit();
      }
      else if (operation === 'undo' || operation === 'redo') {
        const from = operation === 'undo' ? history : redo, to = operation === 'undo' ? redo : history;
        if (!from.length) return;
        const previous = mesh;
        replace(from[from.length - 1], true);
        from.pop(); to.push(previous); selected = []; writeModelingTools(); finishPaperChain(); paper.clearMeasurement(); syncCurves(); syncHead(); paper.sync();
      } else {
        if (mode.value === 'curve' && operation !== 'scale-all' && operation !== 'point') {
          throw new Error('Choose Vertex, Edge or Face to edit the mesh.');
        }
        const previous = mesh;
        let values = axes.map(input => input.valueAsNumber);
        if (['point', 'move', 'extrude', 'set-vertex'].includes(operation) && !values.every(Number.isFinite)) throw new Error('Enter a number for each axis.');
        const locked = axis();
        if (operation === 'point') values = snapped(values);
        if (['move', 'extrude'].includes(operation)) values = values.map((n, i) => locked < 0 || locked === i ? n : 0);
        if (operation === 'set-vertex') {
          if (mode.value !== 'vertex' || selected.length !== 1) throw new Error('Select one vertex to set its XYZ position.');
          const original = mesh.points[selected[0]];
          values = sub(snapped(values, i => locked < 0 || locked === i), original)
            .map((n, i) => locked < 0 || locked === i ? n : 0);
          operation = 'move';
        }
        if (operation.startsWith('scale')) values = factors();
        const options = ['move', 'scale', 'scale-all', 'smooth'].includes(operation) ? editOptions() : {};
        replaceSurface(meshEdit(mesh,operation,selected,values,mode.value,options),previous,true);
        remember(previous);
        if (operation === 'point') {
          mode.value = 'vertex';
          selected = [mesh.points.length - 1];
        } else if (['delete', 'subdivide', 'subdivide-all', 'extrude'].includes(operation)) selected = [];
      }
      paint();
    } catch (error) { status(error.message); }
  }
  const pointer = event => {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * width / rect.width, (event.clientY - rect.top) * height / rect.height];
  };
  const planar = ([x, y], depth = 0) => {
    const size = zoom * projectionScale(depth);
    return add(scale(basis[0], x / size), scale(basis[1], -y / size));
  };

  let paperChain=null,paperFrame=0;
  function finishPaperChain(){paperChain=null;}
  function placeOnPaper(kind,point,plane){
    const previous=mesh;
    let measured=null;
    if(mesh.construction&&kind!=='contour')throw new Error('Detach the construction before adding mesh points.');
    if(kind==='contour'){
      const curves=[...contours()];
      const continuing=paperChain?.kind==='contour'&&paperChain.plane===plane&&curves[paperChain.index];
      const index=continuing?paperChain.index:curves.length;
      const curve=continuing?curves[index]:{closed:false,knots:[]};
      if(curve.knots.some(k=>Math.hypot(...sub(k.p,point))<1e-7))throw new Error('This contour already has a knot at that point.');
      curves[index]=smoothContour({...curve,knots:[...curve.knots,contourKnot(point)]});
      replace({...mesh,curves},true);
      paperChain={kind,plane,index};
      mode.value='curve';contourPanel.open=true;activeCurve=index;activeKnot=curves[index].knots.length-1;partMenu.value='p';
      syncCurves();
    }else{
      let index=mesh.points.findIndex(p=>Math.hypot(...sub(p,point))<1e-7);
      let next=mesh;
      if(index===-1){index=mesh.points.length;next=meshEdit(mesh,'point',[],point);}
      if(kind==='edge'&&paperChain?.kind==='edge'&&paperChain.index!==index){
        if(!meshEdges(next).some(edge=>edgeKey(edge)===edgeKey([paperChain.index,index]))){
          next=meshEdit(next,'connect',[paperChain.index,index]);
        }
        measured=[next.points[paperChain.index],next.points[index]];
      }
      if(next!==mesh)replace(next,true);
      paperChain=kind==='edge'?{kind,index}:null;
      mode.value='vertex';selected=[index];
    }
    place.checked=false;brush.value='';
    if(mesh!==previous)remember(previous);
    return measured;
  }
  const paper=mountWorkplanes(get('[data-workplanes-panel]'),{
    mesh:()=>mesh,visible:()=>!root.hidden,paint,status,
    commit(next){commitHeadInput();const before=mesh;replace({...mesh,workplanes:next.workplanes},true);remember(before);},
    face(frame){view.value='Paper';center=[...frame.origin];paint();},
    targets:()=>mesh.head?Object.fromEntries(headFrames(mesh.head).map((frame,i)=>['ring'+i,frame])):{},
    targetLabels:()=>mesh.head?headRegions.map((name,i)=>['ring'+i,name]):[],
    ray([x,y]){
      const point=add(center,planar([x-width/2,y-height/2]));
      if(!perspective())return {origin:add(point,scale(basis[2],30)),direction:scale(basis[2],-1)};
      const origin=add(center,scale(basis[2],cameraDistance));
      return {origin,direction:sub(point,origin)};
    },
    clipped:point=>perspective()&&point[2]>=cameraDistance*.94,
    place:placeOnPaper,finish:finishPaperChain,
    construction(next,stage){
      commitHeadInput();
      const before=mesh;
      replace(next,true);
      remember(before);
      selected=[];
      if(!before.construction||before.construction.stage!==stage){
        mode.value=stage==='profiles'?'curve':'face';
        activeCurve=mesh.curves.length-1;activeKnot=0;
        if(!before.construction)fit();
      }
      syncCurves();
    },
    surfaceAppearance(update){
      const before=mesh;
      replace({...mesh,traceSurface:{...(mesh.traceSurface??traceSurfaceDefaults),...update}},true);
      remember(before);
    },
    detachConstruction(){
      if(!mesh.construction)return;
      const before=mesh;
      replace(detachTraceConstruction(mesh),true);
      remember(before);
      syncCurves();
    },
    geometry(next){
      if(mesh.head||mesh.nose)throw new Error('Duplicate this component as Mesh before adding traced geometry.');
      const before=mesh;
      replace(next,true);
      if(before!==mesh)remember(before);
      if(mesh.curves?.length){mode.value='curve';contourPanel.open=true;activeCurve=mesh.curves.length-1;activeKnot=0;}
      syncCurves();
    }
  });

  function dragOffset([x, y], anchor) {
    const locked = axis(), origin = screen(anchor);
    let delta = planar([x, y], origin[2]);
    if (locked >= 0) {
      const next = screen(anchor.map((n, i) => n + (locked === i ? .1 : 0)));
      const [dx, dy, depth] = sub(next, origin), norm = dx * dx + dy * dy;
      if (norm < .04) throw new Error('Choose a view that shows the ' + constraint.value + ' axis.');
      const projectedAmount = (x * dx + y * dy) / norm;
      const factor = perspective() ? (cameraDistance - origin[2]) /
        Math.max(cameraDistance * .05, cameraDistance - next[2] + projectedAmount * depth) : 1;
      delta = [0, 0, 0];
      delta[locked] = .1 * projectedAmount * factor;
    }
    // Round the active coordinates of the anchor and move the whole selection together.
    return sub(snapped(add(anchor, delta), i => Math.abs(delta[i]) > 1e-8), anchor);
  }
  function dab(p) {
    const hit = surfaceAt(p);
    if (!hit) return;
    const point = hit.ids.reduce((sum, id, i) => add(sum, scale(mesh.points[id], hit.weights[i])), [0, 0, 0]);
    const visible = id => {
      const p = projected[id];
      return (surfaceAt(p)?.depth ?? p[2]) <= p[2] + .004;
    };
    const next = meshBrush(mesh, point, basis[2], Number(get('[data-radius]').value),
      Number(get('[data-strength]').value), brush.value, visible);
    replaceSurface(next,mesh,false);
  }

  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoom = Math.max(12, Math.min(1600, zoom * Math.exp(-event.deltaY * .001)));
    paint();
  }, {passive: false});
  canvas.addEventListener('pointerdown', event => {
    if (gesture || ![0, 2].includes(event.button)) return;
    commitHeadInput();
    status('');
    canvas.focus();
    const p = pointer(event);
    if (event.button === 2 && !perspective()) return;
    try {
      if (event.button === 2) gesture = {kind: 'orbit', origin: p, yaw, pitch};
      else if (paper.click(p)) return;
      else if (mode.value === 'curve') {
        const control = pickControl(p);
        if (control) {
          activeCurve = control.index; activeKnot = control.id; partMenu.value = control.part;
          syncCurves();
          gesture = {kind:'control', origin:p, before:mesh, ...control};
        }
      } else if (brush.value) {
        gesture = {kind: 'brush', origin: p, last: p, before: mesh};
        dab(p);
      } else if (place.checked) {
        if(mesh.construction)throw new Error('Detach the construction before adding mesh points.');
        const depth = -dot(center, basis[2]);
        const world = add(add(center, scale(basis[2], depth)), planar([p[0] - width / 2, p[1] - height / 2], depth));
        const onPlane = snapped(world);
        const previous = mesh;
        replace(meshEdit(mesh, 'point', [], onPlane), true);
        remember(previous);
        selected = [mesh.points.length - 1];
      } else {
        const id = pick(p);
        if (event.shiftKey && id !== undefined) {
          selected = selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id];
        } else if (id === undefined) selected = [];
        else {
          if (!selected.includes(id)) selected = [id];
          const ids = mode.value === 'face' ? mesh.faces[id] : mode.value === 'edge' ? edges[id] : [id];
          const anchor = scale(ids.reduce((sum, point) => add(sum, mesh.points[point]), [0, 0, 0]), 1 / ids.length);
          gesture = {kind: 'move', origin: p, before: mesh, clicked: id, anchor};
        }
      }
      if (gesture) canvas.setPointerCapture(event.pointerId);
      paint();
    } catch (error) { gesture = null; status(error.message); }
  });
  canvas.addEventListener('pointermove', event => {
    const p = pointer(event);
    hover = p;
    if (!gesture && !brush.value) {
      if(paper.move(p)&&!paperFrame)paperFrame=requestAnimationFrame(()=>{paperFrame=0;if(!root.hidden)paint();});
      return;
    }
    try {
      if (gesture) {
        const [x, y] = sub(p, gesture.origin);
        if (gesture.kind === 'orbit') {
          yaw = gesture.yaw - x / 220;
          pitch = Math.max(-1.53, Math.min(1.53, gesture.pitch + y / 220));
        } else if (gesture.kind === 'brush' && Math.hypot(...sub(p, gesture.last)) >= 8) {
          dab(p); gesture.last = p;
        } else if (gesture.kind === 'control' && (mesh !== gesture.before || Math.hypot(x, y) > 3)) {
          const {before,index,id,part,anchor} = gesture;
          replace(applyControl(before,index,id,part,add(anchor,dragOffset([x,y],anchor))),false);
        } else if (gesture.kind === 'move' && (mesh !== gesture.before || Math.hypot(x, y) > 3)) {
          gesture.moved = true;
          const before = gesture.before;
          replaceSurface(meshEdit(before,'move',selected,dragOffset([x,y],gesture.anchor),mode.value,editOptions()),before,false);
        }
      }
    } catch (error) { status(error.message); }
    paint();
  });
  function finishGesture(cancelled) {
    if (!gesture) return;
    const {before, kind, moved, clicked} = gesture;
    gesture = null;
    if (!cancelled && kind === 'move' && !moved) selected = [clicked];
    if (before && before !== mesh) {
      if (cancelled) replace(before, false);
      else { replace(mesh, true); remember(before); }
    }
    paint();
  }
  canvas.addEventListener('pointerup', () => finishGesture(false));
  canvas.addEventListener('pointercancel', () => finishGesture(true));
  canvas.addEventListener('lostpointercapture', () => finishGesture(true));
  canvas.addEventListener('pointerleave', () => { hover = null; paper.move(null); paint(); });
  view.addEventListener('change',()=>{
    const registration=tracingView();
    if(registration)paper.selectTracingPlane(registration.plane);
    if(registration||viewingRegistration)fit();
    paint();
  });
  opacity.addEventListener('input',paint);
  shading.addEventListener('change', paint);
  primitive.addEventListener('change', updatePrimitive);
  snap.addEventListener('change', paint);
  spacing.addEventListener('input', paint);
  mode.addEventListener('change', () => {
    selected = []; place.checked = false;
    if (mode.value === 'curve') { brush.value = ''; contourPanel.open = true; }
    paint();
  });
  curveMenu.addEventListener('change', () => {
    activeCurve = Number(curveMenu.value); activeKnot = 0; partMenu.value = 'p';
    mode.value = 'curve'; brush.value = ''; place.checked = false;
    syncCurves(); paint();
  });
  knotMenu.addEventListener('change', () => { activeKnot = Number(knotMenu.value); paint(); });
  partMenu.addEventListener('change', paint);
  get('[data-curve-closed]').addEventListener('change', () => command('curve-closed'));
  place.addEventListener('change', () => { if (place.checked) { mode.value = 'vertex'; brush.value = ''; selected = []; paint(); } });
  brush.addEventListener('change', () => {
    if (brush.value) { place.checked = false; if (mode.value === 'curve') mode.value = 'vertex'; }
    paint();
  });
  root.addEventListener('change',event=>{
    if(!mesh.configurations?.active||!modelingToolFields.some(key=>event.target===configTool(key)))return;
    const before=mesh;
    try{replace(configurationSnapshot(),true);remember(before);paint();}
    catch(error){status(error.message);writeModelingTools();}
  });
  root.addEventListener('click', event => {
    const operation = event.target.closest('[data-mesh]')?.dataset.mesh;
    if (operation) command(operation);
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (gesture) finishGesture(true); else command('close'); }
    if (event.target === canvas && !event.metaKey && !event.ctrlKey && /^[xyz]$/i.test(event.key)) {
      const key = event.key.toUpperCase();
      constraint.value = constraint.value === key ? 'Free' : key;
      status(constraint.value === 'Free' ? 'Free movement' : constraint.value + ' axis locked');
    }
    if (event.target === canvas && ['Delete', 'Backspace'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); command('delete');
    }
    if (event.target === canvas && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); event.stopPropagation(); command(event.shiftKey ? 'redo' : 'undo');
    }
  });
  return {
    open(object, onSave, onDone) {
      opener = document.activeElement;
      mesh = object.topology; save = onSave; finished = onDone;
      configRequest++;configPending=false;configList=null;
      configField('name').value='';configField('parent').value='';
      const entry=mesh.configurations?.entries.find(item=>item.name===mesh.configurations.active);
      if(entry)configField('name').value=entry.name;
      headChange = null; cancelAnimationFrame(headFrame); headFrame = 0;
      headRegion.value = '3'; syncHead();
      history = []; redo = []; selected = []; gesture = null; hover = null;
      yaw = .55; pitch = .34; mode.value = mesh.head ? 'face' : 'vertex'; view.value = 'Front'; brush.value = ''; place.checked = false;
      shading.value = 'Solid'; constraint.value = 'Free'; snap.checked = false;
      activeCurve = mesh.head ? 3 : 0; activeKnot = 0; partMenu.value = 'p'; syncCurves();
      get('[data-proportional]').checked = false; get('[data-mirror]').value = 'Off';
      get('[data-loft-first]').value = '1'; get('[data-loft-last]').value = '';
      writeModelingTools(); paper.reset();
      opacity.value=48;
      syncConfiguration();
      if(entry)configField('parent').value=entry.parent??'';
      axes.forEach(input => { input.value = '0'; });
      get('[data-mesh-name]').textContent = object.name;
      status('');
      root.hidden = false;
      fit(); paint(); canvas.focus();
    }
  };
}
