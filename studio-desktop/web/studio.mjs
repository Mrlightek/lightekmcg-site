import {openWardrobeWorkshop} from './wardrobe-workshop.mjs';
import {openIllustratedPartsWorkshop} from './illustrated-parts-workshop.mjs';
import {openModularCharacterWorkshop} from './modular-character-workshop.mjs';
import {editHairLock} from './hair-dynamics.mjs';
import {dialoguePlan,exrPlan,requireLine} from './output-inputs.mjs';
import {mountAssetMap} from "./asset-map.mjs";
import {mountImages} from "./image-studio.mjs";
import {openLabelStage} from './label-stage.mjs';
import {arrangeLabel} from './label-groove.mjs';
import {openArtistryWorkshop} from './artistry-workshop.mjs';
import {desktopStage} from './desktop-stage.mjs';
import {ObjectSession,installObjectBrowser} from './lom-session.mjs';
import {isGrannyOpening,stageGrannyOpening} from './granny-scene.mjs';
import {heldPropKinds} from './held-props.mjs';
import {validateChibiRig,sampleTrack,setChibiKey,importChibiDirectory,motionFile,captureMotion,installMotion} from './chibi-rig.mjs';
import {mountLocalImages} from './lii.mjs';
import {openTraceWorkshop} from './chibi-trace-workshop.mjs';
import {openGlamWorkshop} from './glam-workshop.mjs';
import {openPhotoChibiWorkshop} from './photo-chibi-workshop.mjs';
import {openPhotoTemplateWorkshop} from './photo-template-workshop.mjs';
import {createAuthoredRig,kaiTemplate} from './chibi-author.mjs';
import {buildVaultToHorizon} from './vault-horizon.mjs';
import {mountHumanWorkshop} from './human-workshop.mjs';
import {mountMotionWorkshop} from './motion-workshop.mjs';
import {mountEffectsWorkshop} from './effects-workshop.mjs';
import {configureProductionLibrary} from './local-production-library.mjs';
import {motionLabels,humanMotionLibrary} from './performance-library.mjs';
import {anatomyLibrary,bodies} from './anatomy-library.mjs';
import {effectTypes,newSceneEffect} from './scene-effects-library.mjs';
import {starterRecipes} from './starter-recipes.mjs';
import {newHumanGraph} from './human-character-graph.mjs';
import {emptySession,newTrack,newClip,newInstrumentTrack,newRhythmTrack,newNote,sessionSeconds,validateSession,addRecording,splitClip,importMusicFile,renderMusicSession,musicWav,playMusicSession,extractMusicSample,sourceBytes,playInstrumentNote,playAudioBuffer,decodeMusicSource} from './music-session.mjs';
import {isolateExcerpt,peakMatch,extractionNames} from './music-extraction.mjs';
import {getPatch,articulations,performancePatches} from './acoustic-performance.mjs';
import {sessionWorkspace} from './music-session-view.mjs';
import {defaultMastering,analyzeMaster} from './music-mastering.mjs';
import {beginRecording} from './music-recording.mjs';
import {defaultTrackFX,setAutomationPoint,getSection} from './music-production.mjs';
import {midnightMas,caribbeanOriginalTitle} from './caribbean-production.mjs';
import {editGuardianBackdrop} from './guardian-backdrop-editor.mjs';
import {importDialogueHandoff} from './lmmi-dialogue-handoff.mjs';
import {guardianTemplate,guardianChoreography,strikeCueCompatible} from './guardian-ident.mjs';
import {loadMotionGraphics,effectFile,readEffectFile} from './motion-graphics.mjs';
import {starterOutputTitle} from './lmmi-starters.mjs';
import {mountCreativeWorkspace} from './creative-workspace.mjs';
import {dialoguePending} from './creative-actions.mjs';
import {creatorObjectives,creatorEvidence,interpretCreator,productDraft} from './creator.mjs';
import {buildNose} from './mesh-nose.mjs';
import {newThirdEyeSettings,scanFields,scanLensNames,stageAttention,validateThirdEyeSettings} from './stage-attention.mjs';
import {eyeCameraViews,eyeModes,eyeSides,eyeViewMode,hasEyeRig,newEyeState,validateEyeState} from './stage-eye-state.mjs';
import {createThirdEye,thirdEyeAttachment} from './stage-third-eye.mjs';
import {cameraDetailBands,defaultModelCameraDetail,validateModelCameraDetail} from './mesh-configurations.mjs';
import {cameraDetailRequests,observeCameraStage,planModelCameraDetail,prepareCameraDetail} from './model-camera-detail.mjs';
import {buildHead,copyHeadMesh} from './mesh-head.mjs';
import {emptyMesh} from './mesh-topology.mjs';
import {captionFonts,captionLimit,captionStyle,editDialogueCaptions,exportSRT,generateCaptions,importSRT,newCaption} from './captions.mjs';
import {seriesAspect} from './caption-paint.mjs';
import {applyDirectorDraft,directorApproaches,directorDraft as draftDirectorBoard} from './storyboard-director.mjs';
import {boardCamera,directorMoves} from './storyboard-camera.mjs';
import {chunkQualities} from './chunk-quality.mjs';
import {effectiveVideoBackend,effectiveVideoQuality,placementProblem,placeRenderedClip,planChunks,VideoRenderBackend,videoBackends} from './chunk-render.mjs';
import {applyRenderedOverlays,attachChunkPreview,chunkExportPainter,connectChunkMedia,renderMediaAt} from './chunk-media.mjs';
import {activeBible,actingFields,assetPath,aspects as bibleAspects,bibleForActor,bibleLimit,characterLimit,compileBibleScene,
  identityFields,newBible,newBibleCharacter,portableBible,presets as biblePresets,styleFields,taggedBibleEntries,
  validateBibleLibrary,views as bibleViews} from './series-bible.mjs';
import {compileReferencePack} from './reference-pack.mjs';
import {adjustedRange,captionTrack,dialogueTrack,freezePicture,pictureAt,pictureTrack,removeTimelineClip,scoreTrack,timelineCapacity,
  timelineBounds,timelineClips,timelineEnd,timelineLimit,timelineRanges,writeRange} from './timeline-edit.mjs';
import {blankVocalGrid,copyGrid,gridAnchor,gridHz,noteNames,retimeBeatCues,snapPitch,vocalBeatPlan} from './vocal-grid.mjs';
import {mountVocalGrid} from './vocal-grid-view.mjs';
import {blankRack,nativeRackAvailable,processRack,rackHasEffects,rackSpeedChanges,rackValues,retimeMouthCues} from './voice-rack.mjs';
import {bindStoryboard,boardLineId,boardShotId,boardSpans,boundBlock,readyBlock,storyboardLimit,storyboardShots} from './storyboard.mjs';
import {applyCutoutMotion,captureCutout} from './pose-capture.mjs';
import {depthSamples,reliefMesh,reliefMorph} from './photo-relief.mjs';
import {appendJoint,autoWeights,createMeshRig,exportMotion,keyJoint,meshRig,retargetMotion,setVertexWeight,syncJoinedSurface,setGazeAxis} from './rig-authoring.mjs';
import {rigEditorState,rigInspector} from './rig-inspector.mjs';
import {solveRigPose} from './stage3d-assets.mjs';
import {graphDocument,pinTake,recoverTake,takeSchema} from './dialogue-graph.mjs';
import {openEXR} from './exr.mjs';
import {renderStage3D} from './stage3d-render.mjs';
import {blankBible,readBible,readPack} from './production-format.mjs';
import {documentaryPack,buildDocumentaryReels,documentaryWorkflow,recordPlanReview,planReviewCurrent} from './documentary-production.mjs';
import {applyEditorialTracks,assembleEpisode,biblePack,buildPackReels,editableCuts,editableTrackDocument,editorialFile,importEditorial,productionCatalog,readSeries,resolveBible} from './production.mjs';
import {deliveryFrames,deliveryRates,rateNumber,renderJob,renderRange} from './render-queue.mjs';
import {jointRotation,parseGLB,loadStageTextures,textureURL,validateRig} from './stage3d-assets.mjs';
import {dependencySetup} from './local-setup.mjs';
import {blenderSetup} from './blender-setup.mjs';
import {dailyAngles,defaultCameraAttachment,groupBlocking,lensKits} from './stage3d-cinema.mjs';
import {invalidateMotion,motionPosition,workshopLayout} from './stage3d-motion.mjs';
import {extendedStageControls,extendedObjectControls,gripControls,typeDefaults,atmosphereDefaults,precipitationDefaults,stormDefaults} from './stage3d-controls.mjs';
import {blankStage3D,defaultCamera3D,newObject3D,objectLimit3D,parseOBJ,shapes3D,validateStage3D} from './stage3d-project.mjs';
import {artworkRoles,cutoutPivot,defaultDepth} from './artwork.mjs';
import {generateSet,setRecipes} from './procedural-set.mjs';
import {createPortraitPrep,hasCutout,loadPortrait} from './portrait-prep.mjs';
import {applyPerformance} from './performance.mjs';
import {autotracePortrait,characterFile,createCharacter,fitPortrait,openCharacterFile,portraitFile} from './characters.mjs';
import {buildDraft,moveDraftActor,requestPlan,sceneContext} from './nevaeh.mjs';
import {productionDraft,productionReadiness} from './lmmi.mjs';
import {blankSequence,clipPositions,documentBytes,editLimits,readSequence,sceneFrames,sequenceAudioPositions,sequenceFrames,sourceAt} from './sequence.mjs';
import {neutralLight,standardPractical} from './cinematography.mjs';
import {resolvePropertyLinks,sample,blankProject,defaultRig,readProject,fps,finishColors,chairNames,expressions,activeTake,lastAt,clamp,attachChair,setAnchors,horizontalOffsetLimit,groundSurfaces,cameraMoves,cameraGates,lensProfiles,actorPose,weatherPresets,pocketVoicePresets} from './project.mjs';
import {blankSet,displayLength,importDimensionPreset,parseLength,placeProp,propPresets,readSetFile,snapProp,snapPropWall,validateSet} from './measured-set.mjs';
import {stage,cameraView,defaultTitleStyle,loadArt,pictureFade,renderCaptionMonitor,renderDeliveryOverlay} from './scene.mjs';
import {createMetalPreview} from './metal-preview.mjs';
import {assignedActor,blockScreenplayScene,emptyPlanning,inferBlocking,parseScreenplay,screenplayLimit} from './screenplay.mjs';
import {isStoryProduction,productionScenes,workbenchState,prepareStoryScene} from './production-workbench.mjs';
import {beatPresets,emptyPattern} from './score.mjs';
import {rhythmView,rhythmLaneInspector,rhythmSourceLibrary,rhythmSampleLibrary,originalPhraseSamples} from './rhythm-view.mjs';
import {newRhythm,copyRhythm,validateRhythm,toggleRhythmHit,changeGrid,changePreset,clearRhythm,hasRhythm,phraseBars,laneHits,stepEvents,defaultPitch,clearLane,resizePhrase,newRhythmLane,duplicateRhythmLane,deleteRhythmLane,materializeLane,rhythmFromSession,layerRhythm,maxLanes} from './rhythm-pattern.mjs';
import {amplitudeCues,decode,monoVoiceWav,prepareVoiceAudition,editorialWaveChunks,episodeWaveChunks,makeMix,makeSequenceMix,prepareEditorialPlayback,prepareEpisodePlayback,preparePlayback,prepareSequencePlayback,toData,importGuardianCue,guardianAudio,bouncePatternSource} from './sound.mjs';

async function startStudio() {
  const $=id=>document.getElementById(id);
  const caps=await fetch('/api/status').then(r=>r.json());
  let project=blankProject(), frame=0, tab='Set', actorId, lineId, shotId='master';
  let musicPlayback=null,musicAttempt=0,musicBusy=false,musicTrack=null,musicClip=null,musicCursor=0,labelMasters=[],labelLoaded=false,labelLoading=false;
  let pianoBar=0,pianoOctave=5,pianoNote=null,masterMetrics=null,recordingTake=null;
  const musicSession=()=>project.musicSession??emptySession();
  let musicSection=0,musicHistoryProject=null,musicUndo=[],musicRedo=[];
  let musicPane='track',musicLibraryTab='instruments',musicInstrument='tenor-pan',musicPreviewPatch=null,musicStepRecord=false,musicKeyboardOctave=4,musicZoom=1,musicExpanded=false,musicLibraryFilter='';
  const liveNotes=new Map();let labelPreview=null,musicDrag=null,rhythmPreview=null,rhythmPreviewWanted=false,rhythmEditTrack=null,rhythmAudition=null;let rhythmBar=0,rhythmHalf=0,rhythmLane=null,rhythmStep=0,rhythmInspect=false,rhythmPreviewBar=false,rhythmSourceSection='all',rhythmSourcePart='all',midnightBeatSource=null;
  const originalBeatSource=()=>midnightBeatSource??=midnightMas();
  function releaseLive(key){const entry=liveNotes.get(key);if(!entry)return;liveNotes.delete(key);entry.released=true;entry.voice?.release();$('score-workspace').querySelectorAll('[data-live-pitch="'+entry.pitch+'"]').forEach(e=>e.classList.remove('active'));}
  function releaseAllLive(){for(const key of Array.from(liveNotes.keys()))releaseLive(key);}
  async function pressLive(key,pitch){
    if(liveNotes.has(key)||tab!=='Music'||musicPane!=='performance')return;
    if(liveNotes.size>=12)return;
    let selected=musicSession().tracks.find(t=>t.id===musicTrack),track=musicPreviewPatch?newInstrumentTrack(musicPreviewPatch):selected?.performance?selected:newInstrumentTrack(musicInstrument);
    if(musicStepRecord&&selected?.performance&&!musicPreviewPatch){const s=musicClone(),t=s.tracks.find(t=>t.id===musicTrack),beat=Math.round(musicCursor*(s.tempo??90)/60*4)/4;nudgeStep(t,beat,pitch);musicCursor=(beat+.5)*60/(s.tempo??90);pianoBar=Math.floor(beat/4);commitMusic(s);track=t;}
    const entry={pitch,released:false};liveNotes.set(key,entry);$('score-workspace').querySelectorAll('[data-live-pitch="'+pitch+'"]').forEach(e=>e.classList.add('active'));
    try{entry.voice=await playInstrumentNote(track,pitch,.82,musicSession().sources);if(entry.released)entry.voice.release();}catch(error){releaseLive(key);report(error);}
  }
  function nudgeStep(track,beat,pitch){const n=newNote(pitch,beat,.5,.82);track.performance.notes.push(n);pianoNote=n.id;}
  function paintMusicCursor(){if(rhythmPreview&&musicPane==='beat'){const p=currentRhythm(),step=Math.floor(rhythmPreview.position()*(musicSession().tempo??90)/60*p.steps/4)%(p.steps*phraseBars(p));for(const el of $('score-workspace').querySelectorAll('[data-rhythm-step]'))el.classList.toggle('current-step',Number(el.dataset.rhythmStep)===step);}
 const position=musicPlayback?.position?.();if(musicPlayback?.ended?.())musicPlayback=null;if(Number.isFinite(position)&&tab==='Music'){for(const lane of $('score-workspace').querySelectorAll('[data-daw-lane]')){const head=lane.querySelector('.daw-playhead');if(head)head.style.left=Math.min(100,position/Number(lane.dataset.scale)*100)+'%';}}}
  setInterval(paintMusicCursor,65);
  const resetMusicHistory=()=>{if(musicHistoryProject!==project){musicHistoryProject=project;musicUndo=[];musicRedo=[];musicSection=0;musicTrack=null;musicClip=null;musicCursor=0;pianoNote=null;musicPane='track';musicPreviewPatch=null;musicStepRecord=false;rhythmEditTrack=null;rhythmBar=0;rhythmHalf=0;rhythmLane=null;rhythmStep=0;}};
  let bibleEntry=null,biblePreset='drama';
  let proceduralRecipe='interior',proceduralSeed=1,selectedNle=null;
  const timelineUndo=[],timelineRedo=[];
  let rackBusy=false,rackStep=0,rackAudition,vocalGridView;
  let gridTool='pitch',gridBrush=100;
  let playing=false, exporting=false, canceled=false, rig=false, dirty=false;
  let trackIndex=0, trackClip=0;
  let sequence=blankSequence(), positions=[], sequenceFrame=0, clipId, sequenceDirty=false, sequenceLoading=false;
  let directorDraft=null, directorFrame=0, directorBusy=false, projectRevision=0;
  let lomCastChoices=[],lomCastProject="";
  let directorRequest='',directorMode='studio',directorSource='',directorScene=0;
  let productionSeconds=20;
  let resetActive=true,resetPreview=null,resetCut=null,resetFrame=0;
  let creatorMode=null, creatorProposal=null, creatorProduct=false;
  let creatorRequest='', creatorMessage='', fabricationOpen=false;
  let creatorProductFields={};
  let player, playbackAttempt=0, bassOctave=2, beatPlaying=false;
  let exportHeight=540,queue=[],queueRunning=false,queueLoading=false,reviewStart=0,reviewEnd=null;
  let catalog=null,catalogPending=null,bibleChoice=0,bibleEpisode=0,packChoice=0,packSegment=0,productionReels=[],reelChoice=0;
  let renderSource='scene',renderOutput='mp4',renderRate='24',slateText='',slateSeconds=2,includeSlate=false,includeHDR=false,reviewAngle=0;
  const maximumQueueJobs=12;
  let series={format:'lightek.series',version:1,title:'Untitled series',episodes:[]},seriesSelection=0,builtEpisodeTitle='';
  let metalPreview=null;
  let outlineIndex=0, titleId, propId;
  let screenplayTools=false, productionRole=null;
  const poseTimes=new WeakMap();
  const pendingSaves=new Map();
  const references=new Map();
  window.lightekSaveResult=(request,result)=>{
    const pending=pendingSaves.get(request);
    if(!pending)return;
    pendingSaves.delete(request);
    if(result==='saved')pending.resolve(true);
    else if(result==='canceled')pending.resolve(false);
    else pending.reject(new Error('The file could not be saved.'));
  };
  const canvas=$('viewport');
  async function authenticatedChunkMedia(url){
    const response=await fetch(url,{headers:{'X-Studio-Token':caps.token}});
    if(!response.ok)throw new Error('The local rendered chunk is unavailable.');
    return response;
  }
  connectChunkMedia(authenticatedChunkMedia);
  const chunkPreview=attachChunkPreview($('chunk-preview'),$('chunk-effects'),()=>status('The local rendered chunk could not be previewed.',true));
  const portraitPrep=createPortraitPrep($('portrait-prep'));
  let preparingPortrait=false, object3DId;
  let artworkRole='head', artworkBase='nevaeh', artworkImport=false;
  const expressionOptions=Object.entries(expressions).map(([id,profile])=>[id,profile.label]);
  const escapeHTML=v=>String(v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const id=()=>globalThis.crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(36)).join('-');
  const sequencing=()=>tab==='Sequence';
  const directing=()=>tab==='Nevaeh'&&directorDraft!==null;
  const monitorProject=()=>resetActive&&resetPreview?resetPreview:directing()?directorDraft.scene:project;
  const displayFrame=()=>resetActive&&(resetPreview||resetCut)?resetFrame:sequencing()?sequenceFrame:directing()?directorFrame:frame;
  const currentNle=()=>!sequencing()&&!directing()&&selectedNle
    ?timelineClips(project).find(clip=>clip.kind===selectedNle.kind&&clip.id===selectedNle.id):null;
  const frameCount=()=>resetActive&&resetCut?resetCut.frames:sequencing()?positions[positions.length-1]?.end??0:sceneFrames(monitorProject());
  const displayDuration=()=>sequencing()||resetActive&&resetCut?frameCount()/fps:monitorProject().duration;
  const selectedClip=()=>sequence.clips.find(clip=>clip.id===clipId)??sequence.clips[0];
  const time=()=>frame/fps;
  const visibleCast=()=>project.actors.filter(actor=>!actor.voiceOnly);
  const selectedActor=()=>visibleCast().find(actor=>actor.id===actorId)??visibleCast()[0];
  const selectedShot=()=>project.shots.find(s=>s.id===shotId)??project.shots[0];
  const using3D=()=>project.stage3d&&project.use3D!==false;
  const selectedObject3D=()=>project.stage3d?.objects.find(object=>object.id===object3DId)??project.stage3d?.objects[0];
  const selectedProp=()=>project.measuredSet?.props.find(prop=>prop.id===propId)??project.measuredSet?.props[0];
  const selectedTitle=()=>project.titles?.find(title=>title.id===titleId)??project.titles?.[0];
  const selectedPose=actor=>actor.poses?.find(pose=>pose.time===poseTimes.get(actor))??actor.poses?.[0];
  const selectedLine=()=>project.lines.find(l=>l.id===lineId)??project.lines[0];
  const format=t=>[Math.floor(t/60),Math.floor(t)%60,Math.floor((t%1)*fps+.00001)].map(v=>String(v).padStart(2,'0')).join(':');
  const status=(message,bad=false)=>{$('status').textContent=message;$('status').classList.toggle('failure',bad);};
  const markProject=()=>{
    invalidateMotion();projectRevision++;dirty=true;lomProject?.changed();
    try{resolvePropertyLinks(project);}
    catch(error){report(error);return;}
    status(caps.lom?'Saving local project…':'Unsaved changes');
  };
  const mark=()=>{clearTimelineHistory();markProject();};
  const report=error=>status(error.message||String(error),true);
  const cleanName=(name=project.title)=>name.replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'')||'Lightek-Studio';

  function button(label,attrs='') {return `<button ${attrs}>${escapeHTML(label)}</button>`;}
  function option(value,label,current) {return `<option value="${escapeHTML(value)}" ${String(value)===String(current)?'selected':''}>${escapeHTML(label)}</option>`;}
  function select(label,key,options,value) {return `<label>${label}<select aria-label="${escapeHTML(label)}" data-field="${key}">${options.map(([v,n])=>option(v,n,value)).join('')}</select></label>`;}
  function sliderField(label,key,value,min,max,step,exact=value,units='') {
    const field=escapeHTML(key), name=escapeHTML(label);
    const n=Number(value.toFixed(7));
    return `<label class="slider-field"><span>${name}</span><span class="slider-controls">
      <input type="range" aria-label="${name} slider" data-slider="${field}" min="${min}" max="${max}" step="${step}" value="${n}">
      <input type="text" aria-label="${name}" inputmode="decimal" data-field="${field}"
        ${units?`data-units="${units}"`:`data-min="${min}" data-max="${max}"`} value="${escapeHTML(exact)}">
    </span></label>`;
  }

  function field(label,key,value,min,max,step=.01) {
    return sliderField(label,key,value,min,max,step);
  }

  const characterTypeField=(actor,key)=>select('Character type',key,
    [['','Automatic'],['realistic','Realistic'],['animated','Animated'],['other','Other']],actor.characterType??'');
  function textField(label,key,value,max) {
    return `<label>${label}<input type="text" data-field="${key}" maxlength="${max}" value="${escapeHTML(value)}"></label>`;
  }

  async function api(path,body) {
    const result=await fetch('/api/'+path,{method:'POST',headers:{'X-Studio-Token':caps.token},body});
    if(!result.ok) {
      const problem=await result.json();
      throw new Error(problem.error||'Studio could not complete the operation.');
    }
    return result;
  }

  configureProductionLibrary(async body=>(await api('library',JSON.stringify(body))).json());
  const lomSend=async request=>(await api('lom',JSON.stringify(request))).json();
  mountImages(async request=>(await api("lii/operations",JSON.stringify(request))).json());
  mountAssetMap(async request=>(await api("runtime",JSON.stringify(request))).json());
  if(caps.lom){
    // Source-shipped definitions are registered once per content revision.
    // Evaluators remain native algorithms; editable user derivatives use the same object catalog.
    const resources=[];
    const add=(kind,key,name,data)=>resources.push({id:kind+':'+key,kind,name,data});
    for(const [part,group] of Object.entries(anatomyLibrary))for(const [key,value] of Object.entries(group.values))
      add('anatomy',part+':'+key,part+' · '+value.label,value);
    for(const [key,value] of Object.entries(bodies))add('character',key,value.label,value);
    add('character','kai','Kai',kaiTemplate);
    for(const [key,value] of Object.entries(humanMotionLibrary))add('motion',key,motionLabels[key]||key,value);
    for(const [key,value] of Object.entries(effectTypes))add('effect',key,value.label,newSceneEffect(key,'builtin-'+key));
    for(const patch of performancePatches)add('instrument',patch.id,patch.label,patch);
    for(const recipe of starterRecipes)add('template',recipe.key,recipe.title,recipe);
    lomSend({action:'registerBuiltins',document:{format:'lightek.resource-catalog',version:1,title:'Studio built-in library',resources}}).catch(report);
  }
  const lomProject=caps.lom?new ObjectSession(lomSend,()=>project,readProject,record=>{
    dirty=false;if($('status').textContent==='Saving local project…')status('Saved locally · revision '+record.revision);
  },report):null;
  const lomSequence=caps.lom?new ObjectSession(lomSend,()=>sequence,readSequence,()=>{sequenceDirty=false;},report):null;
  const lomSeries=caps.lom?new ObjectSession(lomSend,()=>series,readSeries,()=>{},report):null;
  const flushObjects=async()=>{await lomProject?.flush();await lomSequence?.flush();await lomSeries?.flush();};
  function validateLomDocument(doc){
    if(doc.format==='lightek.studio')return readProject(doc);
    if(doc.format==='lightek.sequence')return readSequence(doc);
    if(doc.format==='lightek.series')return readSeries(doc);
    throw Error('This object collection is not a production document.');
  }
  async function openDatabase({project:record,document:doc}){
    const next=validateLomDocument(doc);
    if(next.format==='lightek.sequence')await openSequence(next,record);
    else if(next.format==='lightek.series'){
      await lomSeries.bind(next,record);series=next;seriesSelection=0;switchTab('Plan');status('Series database opened');
    }else await openSceneDocument(next,record);
    if(record?.id)await lomSend({action:'projectOpened',project:record.id}).catch(report);
  }
  let episodeBusy=false;
  async function produceEpisode(r){
    if(exporting||episodeBusy||queueRunning||sequenceLoading)throw Error('Wait for the current production job.');
    if(!caps.ffmpeg)throw Error('Install FFmpeg to produce an episode.');
    episodeBusy=true;
    canceled=false;
    $('cancel').hidden=false;
    const progress=text=>{
      if(canceled)throw Error('Episode production canceled.');
      status(text);
    };
    try{
      const plan=r.result;
      const snapshot=await lomSend({action:'open',project:plan.project});
      if(snapshot.project.head!==plan.commit||snapshot.project.revision!==plan.revision)
        throw Error('The screenplay changed. Run production on the latest revision.');
      const {buildEpisode}=await import('./episode-production.mjs');
      const cut=await buildEpisode({plan,run:r.run,source:snapshot.document,api,progress});
      progress('Saving the editable episode…');
      await flushObjects();
      const saved=await lomSend({action:'saveEpisodeCut',project:plan.project,revision:plan.revision,run:r.run,document:cut});
      if(canceled||exporting||queueRunning||sequenceLoading)throw Error('Episode saved in My projects. Export deferred.');
      const stored=await lomSend({action:'open',project:saved.project.id});
      await openDatabase(stored);
      const encoded=await exportCut({source:readSequence(stored.document),kind:'sequence',title:cut.title,height:720,rate:'24'});
      if(!encoded)status('Editable episode saved in My projects. MP4 save canceled.');
    }finally{
      episodeBusy=false;
      if(!exporting)$('cancel').hidden=true;
    }
  }
  const localBrowser=caps.lom&&installObjectBrowser({send:lomSend,produceEpisode,
    desktopRender:options=>desktopStage({...options,api,loadArt,prepareSceneDetail,stage,png,makeMix}),
    canEncode:caps.ffmpeg,ensureProject:()=>sequencing()?null:lomProject.flush(true),current:()=>sequencing()?lomSequence.record:lomProject.record,
    open:openDatabase,flush:flushObjects,recover:async()=>{await lomProject.recover();await lomSequence.recover();await lomSeries.recover();},validate:validateLomDocument,report,downloadFile:download,
    exportCopy:async()=>sequencing()?download(sequenceBlob(readSequence(sequence)),cleanName(sequence.title)+'.ltkcut'):
      saveStudioProject({portable:true})});

  const intelligenceEditor=id();
  let intelligenceLast=0, intelligenceBusy=false, intelligencePending=Promise.resolve();
  function publishIntelligenceActivity(interaction=false) {
    const busy=Boolean(playing||exporting||beatPlaying||rackAudition||queueRunning||directorBusy);
    const now=Date.now();
    if(!interaction&&busy===intelligenceBusy&&(!busy||now-intelligenceLast<8000))return;
    if(interaction&&busy===intelligenceBusy&&now-intelligenceLast<1000)return;
    intelligenceLast=now;intelligenceBusy=busy;
    intelligencePending=intelligencePending.then(()=>api('intelligence/activity',
      JSON.stringify({id:intelligenceEditor,busy}))).catch(()=>{});
  }

  async function download(blob,filename) {
    if(window.webkit?.messageHandlers?.saveFile) {
      const data=await toData(blob), request=id();
      return new Promise((resolve,reject)=>{
        pendingSaves.set(request,{resolve,reject});
        window.webkit.messageHandlers.saveFile.postMessage({file:filename,data,request});
      });
    }
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;
    anchor.click();setTimeout(()=>URL.revokeObjectURL(url),30000);return true;
  }

  function loadWorkspaceArt(scene=project,cut=sequence) {
    return Promise.all([loadArt({actors:[...scene.actors,...cut.clips.flatMap(clip=>clip.scene.actors)]}),
      ...[scene,...cut.clips.map(clip=>clip.scene)].flatMap(item=>[loadStageTextures(item.stage3d),loadMotionGraphics(item.motionGraphics)])]);
  }

  function monitorSource() {
    if(resetActive&&resetCut){
      const selected=sourceAt(resetCut.positions,resetFrame);
      return selected?{scene:selected.clip.scene,time:selected.frame/fps,name:selected.clip.name}:null;
    }
    if(!sequencing())return {scene:monitorProject(),time:displayFrame()/fps};
    const selected=sourceAt(positions,sequenceFrame);
    return selected?{scene:selected.clip.scene,time:selected.frame/fps,name:selected.clip.name}:null;
  }

  function stop() {
    musicAttempt++;rhythmAudition?.release();rhythmAudition=null;rhythmPreview?.stop();rhythmPreview=null;rhythmPreviewWanted=false;musicPlayback?.stop();musicPlayback=null;labelPreview?.stop();labelPreview=null;releaseAllLive();
    rackAudition?.();rackAudition=null;chunkPreview.pause();
    playbackAttempt++; playing=false;beatPlaying=false;publishIntelligenceActivity();
    if(player) {player.stop();player=null;}
    $('play').setAttribute('aria-label','Play');
    $('creative-play').textContent='Play scene';
    const beatButton=$('panel').querySelector('[data-action="play-beat"]');
    if(beatButton)beatButton.textContent='Loop beat';
    $('score-workspace').querySelectorAll('.current-step').forEach(cell=>cell.classList.remove('current-step'));
  }

  async function play() {
    if(exporting)return;
    if(creatorMode)changeCreatorMode('manual');
    if(playing||rackAudition) {stop();return;}
    if(!frameCount())throw new Error('Add a scene to the sequence before playing.');
    if(beatPlaying)stop();
    const {start,end}=sequencing()||resetActive&&resetCut?{start:0,end:frameCount()}:timelineBounds(monitorProject());
    if(!end)throw new Error('Add a timeline clip before playing.');
    if(displayFrame()<start||displayFrame()>=end-1)seek(start);
    const attempt=++playbackAttempt;
    const startPlayback=await (resetActive&&resetCut?prepareEpisodePlayback(resetCut.positions,displayFrame()):sequencing()?
      sequence.editorial?prepareEditorialPlayback(sequenceAudioPositions(sequence),displayFrame(),frameCount()):
      sequence.episode?prepareEpisodePlayback(positions,displayFrame()):prepareSequencePlayback(sequence.clips):
      preparePlayback(monitorProject()));
    if(attempt!==playbackAttempt || exporting)return;
    player=startPlayback(displayFrame()/fps);
    playing=true;publishIntelligenceActivity();$('play').setAttribute('aria-label','Pause');
    $('creative-play').textContent='Pause scene';
    const tick=now=>{
      if(!playing||attempt!==playbackAttempt)return;
      const position=player.time(now);
      if(position>=end/fps){
        stop();
        seek(loopPlayback?start:end-1);
        if(loopPlayback)play().catch(report);
        return;
      }
      const next=Math.floor(position*fps);
      if(next!==displayFrame())seek(next);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const watchedDetail=new WeakSet();
  function prepareSceneDetail(scene,at,view){
    if(scene.use3D===false||!scene.stage3d?.objects.some(object=>object.cameraDetail))return;
    return prepareCameraDetail(scene.stage3d,view??cameraView(scene,at));
  }
  const thirdEyes=new WeakMap();
  function updateAttentionReadout(scene,view,mount,engine){
    const button=$('attention-diagnostics'),readout=$('attention-readout');
    const active=!!mount&&!view.gap&&!!eyeCameraViews(scene.stage3d,view);
    button.hidden=!active;
    const show=active&&button.getAttribute('aria-pressed')==='true';
    readout.hidden=!show;
    if(!show)return;
    const head=scene.stage3d.objects.find(object=>object.id===mount.object);
    const state=stageAttention(head,view.time);
    const report=engine.snapshot();
    const detection=report?.scans.slice().sort((a,b)=>b.priority-a.priority)
      .flatMap(scan=>scan.hits.filter(hit=>hit.changed&&!hit.blocker).map(hit=>({source:scan.type,hit})))[0];
    const id=state?.target??detection?.hit.id,source=state?.source??detection?.source;
    const target=scene.stage3d.objects.find(object=>object.id===id);
    $('attention-event').textContent=target?scanLensNames[source]+' · '+target.name:'Third Eye · Scanning';
    $('attention-response').textContent=state?
      state.phase+' · eye yaw '+state.gaze[1].toFixed(1)+'° · head yaw '+state.headYaw.toFixed(1)+'° · focus '+state.distance.toFixed(2)+' m':
      'Monitoring · automatic response off';
    const detail=target&&observeCameraStage(scene.stage3d,view).observations.find(row=>row.id===id);
    $('attention-detail').textContent=detail?.visible?
      'Eye detail · '+detail.active+(detail.preparing?' · preparing '+detail.preparing:''):
      (target?'Eye detail · outside the open eye view':'');
  }

  function previewThirdEye(scene,view){
    const panel=document.querySelector('[data-third-eye]');
    const mount=thirdEyeAttachment(scene,view,scene===project?selectedObject3D():null);
    if(!mount){
      updateAttentionReadout(scene,view,null);
      if(panel){panel.replaceChildren();delete panel.dataset.report;}
      return;
    }
    let observers=thirdEyes.get(scene);
    if(!observers){observers=new Map();thirdEyes.set(scene,observers);}
    let observer=observers.get(mount.object);
    if(!observer||observer.revision!==projectRevision){
      observer={engine:createThirdEye(),revision:projectRevision,at:-Infinity};
      observers.set(mount.object,observer);
    }
    if(observer.at!==view.time&&(!playing||Math.abs(view.time-observer.at)>=1/8)){
      observer.result=observer.engine.sample(scene.stage3d,mount,view.time,scene.duration);
      observer.at=view.time;
    }
    const next=observer.result?.jobs.find(job=>job.info.status==='queued');
    if(next&&!observer.busy){
      observer.busy=true;
      observer.engine.prepare(scene.stage3d,next).finally(()=>{
        observer.busy=false;
        if(!playing&&observers.get(mount.object)===observer)renderFrame();
      });
    }
    updateAttentionReadout(scene,view,mount,observer.engine);
    if(!panel)return;
    const report=observer.engine.snapshot();
    if(!report)return;
    const parent=scene.stage3d.objects.find(object=>object.id===report.object);
    const names=new Map(scene.stage3d.objects.map(object=>[object.id,object.name]));
    const tuple=values=>values.map(value=>value.toFixed(2)).join(', ');
    const behavior=report.behavior;
    const responding=behavior?.target?names.get(behavior.target):null;
    const response=behavior?'<p data-scan-response><strong>'+escapeHTML(behavior.phase)+'</strong>'+
      (responding?' · '+escapeHTML(responding)+' · '+escapeHTML(scanLensNames[behavior.source]):'')+
      '<br>Head yaw '+behavior.headYaw.toFixed(1)+'° · eye yaw '+behavior.gaze[1].toFixed(1)+'°</p>':'';
    const scans='<ul aria-label="Lens results">'+report.scans.map(scan=>
      '<li data-scan-result="'+scan.type+'"><strong>'+escapeHTML(scanLensNames[scan.type])+'</strong> · '+
      scan.hits.length+' in range · '+scan.at.toFixed(2)+' s · '+scan.frequency+' Hz'+
      (scan.hits.length?'<br>'+scan.hits.map(hit=>escapeHTML(hit.name+(hit.blocker?' (occluded)':hit.predicted?' (predicted)':hit.changed?' (change)':''))).join(', '):'')+'</li>').join('')+'</ul>';
    const html='<p><strong>'+escapeHTML(parent.name)+'</strong> · '+report.time.toFixed(2)+
      ' s · '+report.lookAhead.toFixed(2)+' s ahead</p>'+response+'<ul aria-label="Spatial observations">'+report.objects.map(row=>{
        const visibility=row.visibility==='occluded'?'Occluded by '+names.get(row.blocker):row.visibility==='clear'?'Clear center ray':'Outside visual field';
        const memory=row.lastObserved?'Last observed '+row.lastObserved.time.toFixed(2)+' s · world '+tuple(row.lastObserved.position):'No last observation';
        return '<li><strong>'+escapeHTML(row.name)+'</strong> · '+row.distance.toFixed(2)+' m<br>'+
          'Local '+tuple(row.relative)+' m · velocity '+tuple(row.velocity)+' m/s<br>'+
          escapeHTML(visibility)+' · '+escapeHTML(row.prediction)+'<br>'+
          escapeHTML(memory)+row.preparation.map(asset=>'<br>'+escapeHTML(asset.configuration)+' · '+escapeHTML(asset.status)+
            (asset.status==='ready'?' · '+asset.vertices+' vertices · '+asset.textures+' maps':'')).join('')+'</li>';
      }).join('')+'</ul>'+scans;
    if(panel.dataset.report!==html){panel.dataset.report=html;panel.innerHTML=html;}
  }

  function previewSceneDetail(scene,at){
    if(scene.use3D===false||!scene.stage3d){hideAttentionReadout();return;}
    const view=cameraView(scene,at);
    previewThirdEye(scene,view);
    const requests=cameraDetailRequests(scene.stage3d,view);
    for(const request of requests)if(!watchedDetail.has(request)){
      watchedDetail.add(request);
      request.then(()=>renderFrame(),error=>report(error));
    }
    const hierarchy=document.querySelector('[data-camera-hierarchy]');
    let observed;
    const fov=document.querySelector('[data-camera-fov]');
    if((hierarchy||fov)&&!view.gap){
      observed=observeCameraStage(scene.stage3d,view);
      const {observations,horizontalFov,verticalFov}=observed;
      const angles=horizontalFov.toFixed(1)+'° horizontal · '+verticalFov.toFixed(1)+'° vertical';
      if(fov&&fov.textContent!==angles)fov.textContent=angles;
      if(hierarchy){
        const rows=observations.map(row=>{
          const details=row.parent?'Camera mount':row.visible?
            row.distance.toFixed(2)+' m · '+(Number.isFinite(row.pixels)?Math.round(row.pixels)+' px':'Near plane')+
            ' · '+row.active+(row.preparing?' → '+row.preparing+' preparing':'')+(row.pinned?' · pinned region':'')+(row.eyes?' · '+row.eyes.map(eye=>eye==='left'?'L':'R').join('+'):''):
            'Outside camera frame';
          return '<li data-camera-object="'+escapeHTML(row.id)+'"><strong>'+escapeHTML(row.name)+'</strong><br>'+
            escapeHTML(details)+'</li>';
        }).join('');
        if(hierarchy.dataset.rows!==rows){hierarchy.dataset.rows=rows;hierarchy.innerHTML=rows;}
      }
    }else if(view.gap){
      if(hierarchy){hierarchy.replaceChildren();delete hierarchy.dataset.rows;}
      if(fov)fov.textContent='';
    }
    const output=document.querySelector('[data-camera-detail-status]'),object=selectedObject3D();
    if(output&&object&&scene.stage3d.objects.includes(object)&&!view.gap){
      if(observed?.eyeView){
        const row=observed.observations.find(item=>item.id===object.id);
        output.textContent=row?.visible?row.active:'Outside eye view';
        return;
      }
      const detail=planModelCameraDetail(scene.stage3d,object,view);
      const size=Number.isFinite(detail?.pixels)?' · '+Math.round(detail.pixels)+' projected px':'';
      const label=detail?(requests.length?'Preparing ':'')+detail.name+size+
        (detail.region&&detail.region!==detail.name?' · region pinned':''):'Authored configuration';
      if(output.textContent!==label)output.textContent=label;
    }
  }

  function hideAttentionReadout(){
    $('attention-diagnostics').hidden=true;
    $('attention-readout').hidden=true;
  }

  function renderFrame() {
    const captionMedia=$('caption-media');
    captionMedia.hidden=true;
    if(creatorMode||!$('mesh-workspace').hidden){hideAttentionReadout();chunkPreview.hide();metalPreview?.hide();return;}
    if((!resetActive&&['Music','Voice FX','Plan','Storyboard','Bible','Chunks'].includes(tab))||preparingPortrait){hideAttentionReadout();chunkPreview.hide();return;}
    const selected=tab==='Rig'&&rig?actorId:null;
    const guides=!$('framing-guides').hidden;
    const source=monitorSource();
    if(!source){
      hideAttentionReadout();
      chunkPreview.hide();metalPreview?.hide();
      canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
      return;
    }
    try{
      const portrait=source.scene.deliveryFrame==='portrait';
      const width=portrait?405:1280;
      if(canvas.width!==width)canvas.width=width;
      canvas.closest('.monitor')?.classList.toggle('portrait-delivery',portrait);
      canvas.closest('.screen')?.classList.toggle('portrait-delivery-screen',portrait);
      const clip=source.scene.timelineEdited?pictureAt(source.scene,source.time):null;
      const fade=pictureFade(source.scene,source.time,clip);
      const media=renderMediaAt(clip,source.time);
      if(media){
        if(source.scene.use3D!==false&&source.scene.stage3d)previewThirdEye(source.scene,cameraView(source.scene,source.time));
        else hideAttentionReadout();
        if(!chunkPreview.active())metalPreview?.hide();
        chunkPreview.show(media,playing);
        if(guides||source.scene.captions?.length||fade){
          renderCaptionMonitor(captionMedia,source.scene,source.time,guides);
          captionMedia.hidden=false;
        }
        return;
      }
      chunkPreview.hide();
      previewSceneDetail(source.scene,source.time);
      if(source.scene.timelineEdited&&!clip){
        metalPreview?.hide();stage(canvas,source.scene,source.time,selected,guides);
      }else if(portrait||fade){
        metalPreview?.hide();stage(canvas,source.scene,source.time,selected,guides);
      }else if(source.scene.lmmi){metalPreview?.hide();stage(canvas,source.scene,source.time,selected,guides);}
      else if(!metalPreview?.render(source.scene,source.time,selected,guides,playing))stage(canvas,source.scene,source.time,selected,guides);
    }catch(error){stop();report(error);}
  }

  function seek(value) {
    const at=clamp(Math.round(value),0,Math.max(0,frameCount()-1));
    if(resetActive){
      $('creative-scrub').max=Math.max(0,frameCount()-1);
      $('creative-scrub').value=at;
      $('creative-time').textContent=format(at/fps)+' / '+format(displayDuration());
      if(resetCut){
        resetFrame=at;
        const source=monitorSource();
        renderFrame();
        if(source){
          creative.follow(source.time*fps,cameraView(source.scene,source.time).shot?.id??null);
          $('creative-stage-title').textContent=source.name;
        }
        return;
      }
      if(resetPreview){
        resetFrame=at;renderFrame();
        creative.follow(at,cameraView(resetPreview,at/fps).shot?.id??null);
        return;
      }
    }
    if(sequencing())sequenceFrame=at;else if(directing())directorFrame=at;else frame=at;
    const source=monitorSource();
    const view=source?cameraView(source.scene,source.time):null;
    const shot=view&&!view.gap?view.shot:null;
    if(resetActive)creative.follow(at,shot?.id??null);
    renderFrame();
    $('scrub').value=at; $('clock').textContent=format(at/fps);
    vocalGridView?.seek(at/fps);
    $('shot-label').textContent=shot?(source.name?source.name+' · ':'')+(directing()?'Draft · ':'')+shot.name+' · '+shot.focal+' mm':source?'Picture gap':'Empty sequence';
    if(sequencing()){
      const active=sourceAt(positions,at)?.clip.id;
      $('lanes').querySelectorAll('.clip.sequence').forEach(clip=>clip.classList.toggle('on-air',clip.dataset.sequenceClip===active));
    } else if($('lanes').dataset.liveShot!==(shot?.id??'')) {
      $('lanes').dataset.liveShot=shot?.id??'';
      $('lanes').querySelectorAll('.clip.picture').forEach(clip=>clip.classList.toggle('on-air',(clip.dataset.shot??clip.dataset.draftShot)===shot?.id));
    }
    const pointer=$('lanes').querySelector('.play-line');
    if(pointer)pointer.style.left=`calc(var(--lane-label) + (100% - var(--lane-label) - var(--lane-inset)) * ${at/Math.max(1,frameCount())})`;
  }
  function jump(t) {
    stop();seek(t*fps);
  }

  function navigate(command) {
    if(exporting||!frameCount())return;
    const at=displayFrame();
    if(command==='back'||command==='forward') {
      stop();seek(at+(command==='back'?-1:1));
      return;
    }
    const cutFrame=shot=>Math.ceil(shot.start*fps-1e-8);
    const cutFrames=sequencing()?positions.flatMap(({clip,start})=>[
      start,...clip.scene.shots.map(cutFrame).filter(cut=>cut>clip.inFrame&&cut<clip.outFrame).map(cut=>start+cut-clip.inFrame)
    ]):monitorProject().shots.map(cutFrame);
    const cue=command==='previous-cut'
      ? Math.max(0,...cutFrames.filter(cut=>cut<at))
      : Math.min(frameCount()-1,...cutFrames.filter(cut=>cut>at));
    stop();seek(cue);
  }

  const studioModes={
    stage:['Set','Camera','Light','3D'],
    cast:['Rig','Voice'],
    director:['Plan','Storyboard'],
    editorial:['Sequence','Music','Captions','Finish']
  };
  // Existing projects may open a legacy panel, but it is not an advertised tool.
  const legacyMode={Import:'stage',Bible:'cast',Artwork:'cast',Nevaeh:'director','Voice FX':'cast',Queue:'editorial',Chunks:'editorial'};
  const lastModeTools=new Map();
  const collapsedInspectorCards=new Set();
  let loopPlayback=false;

  function drawModeNavigation(){
    const mode=Object.keys(studioModes).find(key=>studioModes[key].includes(tab))??legacyMode[tab]??'stage';
    if(studioModes[mode].includes(tab))lastModeTools.set(mode,tab);
    for(const button of $('studio-modes').querySelectorAll('button')){
      button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
    }
    for(const button of $('tabs').querySelectorAll('button')){
      const current=button.dataset.tab===tab;
      button.hidden=!studioModes[mode].includes(button.dataset.tab)||(button.id==='import-tab'&&!project.blend);
      button.classList.toggle('active',current);
      button.setAttribute('aria-pressed',String(current));
    }
  }

  function switchTab(next) {
    if(next!=='Music'&&recordingTake){const take=recordingTake;recordingTake=null;take.capture.cancel().catch(report);status('Recording discarded when leaving Music.');}
    resetActive=false;creatorMode=null;
    const changeTimeline=sequencing()||next==='Sequence'||tab==='Nevaeh'||next==='Nevaeh';
    stop();tab=next;
    if(next!=='Rig'&&next!=='Artwork')productionRole=null;
    if(next==='Plan')screenplayTools=false;
    if(next==='Chunks'&&!chunkSettings)refreshChunkSettings().catch(report);
    if(changeTimeline)redraw();
    else{drawPanel();seek(frame);}
  }

  function drawScoreWorkspace() {
    const active=tab==='Music';
    $('score-workspace').hidden=!active;
    $('music-workspace').setAttribute('aria-pressed',String(active));
    $('music-workspace').textContent=active?'Back to edit':'Music workspace';
    document.querySelector('.workspace').classList.toggle('music-mode',active);
    document.body.classList.toggle('daw-mode',active);
    if(active)metalPreview?.hide();
    if(recordingTake&&recordingTake.project!==project){const take=recordingTake;recordingTake=null;take.capture.cancel().catch(report);}
    if(active){
      resetMusicHistory();if(!musicSession().tracks.some(t=>t.id===musicTrack)&&musicSession().tracks.length)chooseMusicTrack(musicSession());
      const workspace=$('score-workspace'),selectors=['.daw-timeline-scroll','.rhythm-scroll','.daw-library','.daw-library-content','.rhythm-inspector','.daw-editor'];
      const positions=selectors.map(q=>{const el=workspace.querySelector(q);return el?[el.scrollLeft,el.scrollTop]:null;});
      const rhythm=currentRhythm();rhythmBar=Math.min(rhythmBar,phraseBars(rhythm)-1);if(rhythm.steps===16)rhythmHalf=0;
      if(!rhythm.lanes.some(l=>l.id===rhythmLane))rhythmLane=rhythm.lanes[0]?.id;
      rhythmStep=Math.max(rhythmBar*rhythm.steps,Math.min(rhythmStep,(rhythmBar+1)*rhythm.steps-1));
      $('score-workspace').innerHTML=sessionWorkspace(musicSession(),{trackId:musicTrack,clipId:musicClip,cursor:musicCursor,library:labelMasters,bar:pianoBar,octave:pianoOctave,noteId:pianoNote,recording:!!recordingTake,metrics:masterMetrics,section:musicSection,history:{undo:musicUndo.length,redo:musicRedo.length},pane:musicPane,libraryTab:musicLibraryTab,libraryFilter:musicLibraryFilter,expanded:musicExpanded,instrument:musicInstrument,previewPatch:musicPreviewPatch,stepRecord:musicStepRecord,keyboardOctave:musicKeyboardOctave,zoom:musicZoom,legacyScore:Boolean(project.music||project.scoreNotes?.length),beatUI:rhythmView(currentRhythm(),{editing:!!musicSession().tracks.find(t=>t.rhythm&&t.id===rhythmEditTrack),playing:rhythmPreviewWanted,tempo:musicSession().tempo??90,bar:rhythmBar,half:rhythmHalf,laneId:rhythmLane,step:rhythmStep,inspect:rhythmInspect,previewBar:rhythmPreviewBar}),rhythmInspector:rhythmLaneInspector(rhythm,{laneId:rhythmLane,step:rhythmStep,sources:musicSession().sources,tempo:musicSession().tempo??90}),rhythmLibrary:musicLibraryTab==='projects'?rhythmSourceLibrary(originalBeatSource(),{section:rhythmSourceSection,part:rhythmSourcePart}):'',rhythmSamples:musicLibraryTab==='samples'?rhythmSampleLibrary(musicLibraryFilter):''});
      selectors.forEach((q,i)=>{const el=workspace.querySelector(q);if(el&&positions[i]){el.scrollLeft=positions[i][0];el.scrollTop=positions[i][1];}});
      if(!labelLoaded&&!labelLoading)refreshLabel().catch(report);
    }
  }
  async function labelRequest(body){return (await api('music-label',JSON.stringify(body))).json();}
  async function refreshLabel(){
    labelLoading=true;
    try{const result=await labelRequest({action:'list'});labelMasters=Array.isArray(result.masters)?result.masters:[];labelLoaded=true;if(tab==='Music')drawScoreWorkspace();}
    finally{labelLoading=false;}
  }
  function commitMusic(next){
    validateSession(next);resetMusicHistory();musicUndo.push(musicSession());if(musicUndo.length>18)musicUndo.shift();musicRedo=[];stop();masterMetrics=null;project.musicSession=next;mark();drawScoreWorkspace();
  }
  function musicSelection(s){const track=s.tracks.find(t=>t.id===musicTrack),clip=track?.clips.find(c=>c.id===musicClip);return {track,clip,asset:s.sources.find(a=>a.id===clip?.sourceId)};}
  function chooseMusicTrack(s){rhythmEditTrack=null;const track=s.tracks[s.tracks.length-1];musicTrack=track?.id;musicClip=track?.clips[0]?.id;pianoNote=null;pianoBar=0;musicPreviewPatch=null;musicPane=track?.performance?'track':track?.clips.length?'sample':'track';}
  const musicClone=()=>{const s=musicSession();return {...s,sources:s.sources.map(a=>({...a})),tracks:s.tracks.map(t=>({...t,clips:t.clips.map(c=>({...c})),...(t.fx?{fx:{...t.fx}}:{}),...(t.automation?{automation:Object.fromEntries(Object.entries(t.automation).map(([key,points])=>[key,points.map(p=>({...p}))]))}:{}),...(t.rhythm?{rhythm:{...t.rhythm,pattern:copyRhythm(t.rhythm.pattern)}}:{}),...(t.performance?{performance:{...t.performance,notes:t.performance.notes.map(n=>({...n}))}}:{})})),...(s.rhythmDraft?{rhythmDraft:copyRhythm(s.rhythmDraft)}:{}),...(s.mastering?{mastering:{...s.mastering}}:{}),...(s.markers?{markers:s.markers.map(m=>({...m}))}:{})};};
  function currentRhythm(s=musicSession()){return s.tracks.find(t=>t.id===rhythmEditTrack&&t.rhythm)?.rhythm.pattern??s.rhythmDraft??newRhythm();}
  async function startRhythmPreview(){
    const s=musicSession(),p=copyRhythm(currentRhythm(s));if(!hasRhythm(p)){stop();drawScoreWorkspace();status('Add a hit or choose a starter rhythm.');return;}
    const track=s.tracks.find(t=>t.id===rhythmEditTrack&&t.rhythm);
    const count=phraseBars(p);p.bars=count;const temp=emptySession();temp.tempo=s.tempo??90;temp.sources=s.sources;temp.masterDb=s.masterDb;temp.mastering=s.mastering;
    temp.tracks=[track?{...track,mute:false,solo:false,rhythm:{startBeat:0,pattern:p},automation:undefined}:newRhythmTrack(p)];
    const from=rhythmPreviewBar?rhythmBar*240/temp.tempo:0,duration=(rhythmPreviewBar?1:count)*240/temp.tempo;
    stop();rhythmPreviewWanted=true;const attempt=musicAttempt;drawScoreWorkspace();status('Preparing rhythm preview…');
    try{const pb=await playMusicSession(temp,from,null,{duration,loop:true});if(attempt!==musicAttempt||tab!=='Music'||musicPane!=='beat'){pb.stop();return;}rhythmPreview=pb;status('Rhythm preview playing');}
    catch(error){if(attempt===musicAttempt){rhythmPreviewWanted=false;drawScoreWorkspace();throw error;}}
  }
  function editRhythm(mutator){const resume=rhythmPreviewWanted,s=musicClone(),track=s.tracks.find(t=>t.id===rhythmEditTrack&&t.rhythm);let p;if(track){p=track.rhythm.pattern;}else{p=s.rhythmDraft??=newRhythm();}mutator(p,s);validateRhythm(p);commitMusic(s);if(resume)startRhythmPreview().catch(report);}
  async function auditionRhythmLane(lane){const s=musicSession(),t=newTrack(lane.name);t.gainDb=Math.max(-48,20*Math.log10(Math.max(.004,lane.level)));t.pan=lane.pan;t.performance={patch:lane.patch,notes:[],...(lane.patch==='custom'?{sourceId:lane.sourceId,root:null,sampleIn:lane.trimIn,sampleOut:lane.trimOut,sampleRate:lane.rate}:{})};rhythmAudition?.release();const attempt=musicAttempt,v=await playInstrumentNote(t,defaultPitch(lane),.95,s.sources);if(attempt!==musicAttempt){v.release();return;}rhythmAudition=v;setTimeout(()=>{v.release();if(rhythmAudition===v)rhythmAudition=null;},lane.patch==='custom'?Math.min(30000,v.duration*1000):Math.min(900,v.duration*1000));}
  function configureRhythmSample(lane,a,s){lane.patch='custom';lane.sourceId=a.id;lane.name=a.title.slice(0,100);lane.trimIn=0;lane.trimOut=a.duration;lane.rate=1;lane.length=Math.max(.03125,Math.min(64,a.duration*(s.tempo??90)/60));if(lane.events)for(const n of lane.events){delete n.articulation;n.length=lane.length;}return lane;}
  function installRhythmSample(s,a){const current=s.tracks.find(t=>t.id===rhythmEditTrack&&t.rhythm),p=current?.rhythm.pattern??(s.rhythmDraft??=newRhythm());if(p.lanes.length>=maxLanes)throw Error('Remove an unused sound first.');const lane={id:id(),name:a.title.slice(0,100),patch:'custom',level:.8,pan:0,mute:false,hits:[]};configureRhythmSample(lane,a,s);p.lanes.push(lane);rhythmLane=lane.id;musicPane='beat';musicExpanded=true;}
  async function importRhythmSamples(files){if(musicBusy)return;musicBusy=true;const current=project,rev=projectRevision,s=musicClone();try{for(const f of files){const a=await importMusicFile(f);if(a.duration>30)throw Error('Trim sample recordings to 30 seconds before importing to a beat.');s.sources.push(a);installRhythmSample(s,a);}if(current===project&&rev===projectRevision){commitMusic(s);status('Samples added as editable sounds. Tap a hit or audition the recording.');}}finally{musicBusy=false;}}
  function rhythmPage(bar,half=0){const p=currentRhythm(),resume=rhythmPreviewWanted&&rhythmPreviewBar;rhythmBar=Math.max(0,Math.min(phraseBars(p)-1,bar));rhythmHalf=p.steps===32?Math.max(0,Math.min(1,half)):0;rhythmStep=rhythmBar*p.steps+rhythmHalf*16;drawScoreWorkspace();if(resume)startRhythmPreview().catch(report);}
  function originalPhrase(section,part){const original=originalBeatSource(),index=section==='all'?-1:Number(section),start=index<0?0:original.markers[index].beat,end=index<0?original.lengthBeats:(original.markers[index+1]?.beat??original.lengthBeats),trackIds=part==='all'?null:[original.tracks[Number(part)].id];return rhythmFromSession(original,{fromBar:start/4,bars:(end-start)/4,trackIds});}
  async function saveRhythmExcerpt(laneId,barOnly){if(musicBusy)return;musicBusy=true;try{const s=musicSession(),p=copyRhythm(currentRhythm(s)),lane=p.lanes.find(l=>l.id===laneId);if(!lane||!laneHits(p,lane).length)throw Error('This sound has no hits to save.');lane.mute=false;p.lanes=[lane];p.bars=phraseBars(p);const temp=emptySession();temp.tempo=s.tempo??90;temp.sources=s.sources;temp.tracks=[newRhythmTrack(p)];const from=barOnly?rhythmBar*240/temp.tempo:0,duration=(barOnly?1:phraseBars(p))*240/temp.tempo;if(duration>125)throw Error('Save a shorter phrase or one bar.');status('Rendering isolated sound locally…');const buffer=await renderMusicSession(temp,{from,duration,onlyTrack:temp.tracks[0].id}),{blob}=musicWav(buffer),title=musicFilename(lane.name)+(barOnly?' bar '+(rhythmBar+1):' phrase')+'.wav',a=await importMusicFile(new File([blob],title,{type:'audio/wav'}));await labelRequest({action:'save',title:a.title,duration:a.duration,data:a.data,peaks:a.peaks,kind:'sample',root:defaultPitch(lane),origin:{title:lane.name,method:'Isolated editable rhythm performance'}});musicLibraryTab='samples';labelLoaded=false;await refreshLabel();status('Isolated sound saved to sample library');}finally{musicBusy=false;}}
  const musicFilename=name=>String(name||'Music').replace(/[^a-z0-9 _-]/gi,'').trim()||'Music';
  async function musicAction(key,value,target){
    if(key==='stop'){stop();drawScoreWorkspace();status('Music stopped');return;}
    if(key==='legacy-off'){stop();project.music=false;project.scoreNotes=[];mark();drawScoreWorkspace();status('Old backing melody disabled and cleared');return;}
    if(key==='rhythm-new'){stop();rhythmEditTrack=null;rhythmBar=0;rhythmHalf=0;rhythmStep=0;rhythmLane=null;musicPane='beat';musicExpanded=true;drawScoreWorkspace();return;}
    if(key==='open-rhythm-track'){stop();const t=musicSession().tracks.find(t=>t.id===value&&t.rhythm);if(!t)return;musicTrack=t.id;musicClip=null;rhythmEditTrack=t.id;rhythmBar=0;rhythmHalf=0;rhythmStep=0;rhythmLane=null;musicPane='beat';musicExpanded=true;drawScoreWorkspace();return;}
    if(key==='rhythm-preview'){if(rhythmPreviewWanted){stop();drawScoreWorkspace();status('Rhythm preview stopped');}else await startRhythmPreview();return;}
    if(key==='rhythm-audition'){const l=currentRhythm().lanes.find(l=>l.id===value);if(l)await auditionRhythmLane(l);return;}
    if(key==='rhythm-prev'||key==='rhythm-next'){const p=currentRhythm(),index=rhythmBar*(p.steps/16)+rhythmHalf+(key==='rhythm-next'?1:-1),pages=p.steps/16;rhythmPage(Math.floor(index/pages),index%pages);return;}
    if(key==='rhythm-inspect'){rhythmInspect=!rhythmInspect;drawScoreWorkspace();return;}
    if(key==='library-rhythm-instrument'){const patch=$('music-instrument-patch')?.value??musicInstrument;musicPane='beat';musicExpanded=true;editRhythm(p=>{rhythmLane=newRhythmLane(p,patch,null,id()).id;});status('Recorded instrument added to beat');return;}
    if(key==='rhythm-lane-select'){rhythmLane=value;drawScoreWorkspace();return;}
    if(key==='rhythm-source-tempo'){const s=musicClone();s.tempo=originalBeatSource().tempo;commitMusic(s);status('Session tempo set to original 106 BPM');return;}
    if(key==='rhythm-source-load'||key==='rhythm-source-layer'){
      if(musicBusy)return;const phrase=originalPhrase(rhythmSourceSection,rhythmSourcePart);
      if(key==='rhythm-source-load'&&rhythmEditTrack&&!confirm('Replace the selected rhythm track with this original performance?'))return;
      if(key==='rhythm-source-load'&& !rhythmEditTrack && hasRhythm(musicSession().rhythmDraft) && !confirm('Replace the current draft? Choose Layer into current beat to keep its sounds.'))return;
      musicPane='beat';musicExpanded=true;rhythmBar=0;rhythmHalf=0;rhythmStep=0;rhythmLane=null;
      editRhythm((p,s)=>{if(key==='rhythm-source-layer'){layerRhythm(p,phrase,id);rhythmLane=p.lanes[p.lanes.length-1].id;}else{Object.keys(p).forEach(k=>delete p[k]);Object.assign(p,phrase);rhythmLane=p.lanes[0].id;if(!s.tracks.length){const original=originalBeatSource();s.tempo=original.tempo;if(rhythmSourceSection==='all'&&rhythmSourcePart==='all'){s.masterDb=original.masterDb;s.mastering={...original.mastering};s.tail=original.tail;}}}});
      status(key==='rhythm-source-layer'?'Original performances layered into this beat':'Original performances loaded into editable beat');return;
    }
    if(['rhythm-phrase-play','rhythm-phrase-layer','rhythm-phrase-sample','rhythm-phrase-save'].includes(key)){
      if(musicBusy)return;const preset=originalPhraseSamples.find(p=>p.id===value);if(!preset)return;
      const original=originalBeatSource(),p=rhythmFromSession(original,{fromBar:preset.bar,bars:preset.bars,trackIds:[original.tracks[preset.part].id]});
      if(key==='rhythm-phrase-layer'){musicPane='beat';musicExpanded=true;editRhythm(q=>{layerRhythm(q,p,id);rhythmLane=q.lanes[q.lanes.length-1].id;});status('Original phrase layered as editable hits');return;}
      musicBusy=true;const current=project,rev=projectRevision;
      try{
        const temp=emptySession();temp.tempo=original.tempo;temp.tracks=[newRhythmTrack(p)];status('Preparing isolated original phrase…');
        if(key==='rhythm-phrase-play'){stop();const attempt=musicAttempt,pb=await playMusicSession(temp);if(attempt!==musicAttempt||project!==current||tab!=='Music')pb.stop();else{labelPreview=pb;status('Playing '+preset.title);}return;}
        const audio=await renderMusicSession(temp,{onlyTrack:temp.tracks[0].id}),{blob}=musicWav(audio),title=musicFilename('Midnight Mas '+preset.title)+'.wav',a=await importMusicFile(new File([blob],title,{type:'audio/wav'}));
        if(key==='rhythm-phrase-save'){await labelRequest({action:'save',title:a.title,duration:a.duration,data:a.data,peaks:a.peaks,kind:'sample',root:defaultPitch(p.lanes[0]),origin:{title:'Midnight Mas',method:'Isolated original performance'}});labelLoaded=false;await refreshLabel();status('Original phrase saved to sample library');}
        else if(project===current&&rev===projectRevision){const s=musicClone();s.sources.push(a);installRhythmSample(s,a);commitMusic(s);status('Original recording loaded as editable sample sound');}
      }finally{musicBusy=false;}return;
    }
    if(key==='rhythm-save-bar'||key==='rhythm-save-phrase'){await saveRhythmExcerpt(value,key==='rhythm-save-bar');return;}
    if(['rhythm-hit','rhythm-clear','rhythm-mute','rhythm-lane-clear','rhythm-add-lane','rhythm-lane-duplicate','rhythm-lane-delete','rhythm-materialize','rhythm-event-add','rhythm-event-clear','rhythm-event-delete'].includes(key)){
      if(musicBusy||exporting)return;
      if(key==='rhythm-hit'){rhythmLane=target.dataset.lane;rhythmStep=Number(value);if(rhythmInspect){drawScoreWorkspace();return;}}
      let hitLane=null;
      editRhythm(p=>{
        const l=p.lanes.find(l=>l.id===(key==='rhythm-hit'?target.dataset.lane:value));
        if(key==='rhythm-hit'){toggleRhythmHit(p,l.id,rhythmStep);if(laneHits(p,l).includes(rhythmStep))hitLane=l;}
        else if(key==='rhythm-clear')clearRhythm(p);
        else if(key==='rhythm-add-lane'){rhythmLane=newRhythmLane(p,'cowbell',null,id()).id;}
        else if(key==='rhythm-lane-duplicate'){rhythmLane=duplicateRhythmLane(p,value,id()).id;}
        else if(key==='rhythm-lane-delete'){deleteRhythmLane(p,value);rhythmLane=p.lanes[0]?.id;}
        else if(l){rhythmLane=l.id;if(key==='rhythm-mute')l.mute=!l.mute;else if(key==='rhythm-lane-clear')clearLane(l);else{
          materializeLane(p,l);const events=stepEvents(p,l,rhythmStep);
          if(key==='rhythm-event-add'){const n={pitch:defaultPitch(l),beat:rhythmStep*4/p.steps,length:l.length??.72,velocity:.8};l.events.push(n);l.events.sort((a,b)=>a.beat-b.beat);hitLane=l;}
          if(key==='rhythm-event-clear')l.events=l.events.filter(n=>!events.includes(n));
          if(key==='rhythm-event-delete')l.events=l.events.filter(n=>n!==events[Number(target.dataset.event)]);
        }}
      });
      if(hitLane&&!rhythmPreviewWanted)await auditionRhythmLane(hitLane);return;
    }
    if(key==='pane'){if(musicPane==='beat'&&value!=='beat')stop();musicPane=value;if(value==='beat'){musicExpanded=true;rhythmEditTrack=musicSession().tracks.find(t=>t.id===musicTrack&&t.rhythm)?.id??null;rhythmBar=0;rhythmHalf=0;rhythmStep=0;}if(value==='notes')musicExpanded=true;musicPreviewPatch=null;releaseAllLive();drawScoreWorkspace();return;}
    if(key==='expand-editor'){musicExpanded=!musicExpanded;drawScoreWorkspace();return;}
    if(key==='library-tab'){musicLibraryFilter='';musicLibraryTab=value;drawScoreWorkspace();return;}
    if(key==='rewind'){stop();musicCursor=0;drawScoreWorkspace();return;}
    if(key==='zoom-in'||key==='zoom-out'){musicZoom=Math.max(1,Math.min(6,musicZoom+(key==='zoom-in'?.5:-.5)));drawScoreWorkspace();return;}
    if(key==='keyboard-up'||key==='keyboard-down'){releaseAllLive();musicKeyboardOctave=Math.max(1,Math.min(8,musicKeyboardOctave+(key==='keyboard-up'?1:-1)));drawScoreWorkspace();return;}
    if(key==='step-record'){musicStepRecord=!musicStepRecord;drawScoreWorkspace();return;}
    if(key==='library-keyboard'){musicInstrument=$('music-instrument-patch')?.value??musicInstrument;musicPreviewPatch=musicInstrument;musicPane='performance';musicStepRecord=false;drawScoreWorkspace();return;}
    if(key==='select-track'||key==='select-clip'||key==='open-note-bar'){if(rhythmPreviewWanted)stop();rhythmEditTrack=null;releaseAllLive();musicPreviewPatch=null;musicStepRecord=false;pianoNote=null;pianoBar=key==='open-note-bar'?Number(value):0;musicTrack=key==='select-track'?value:target.dataset.track;const track=musicSession().tracks.find(t=>t.id===musicTrack);musicClip=key==='select-clip'?value:track?.clips[0]?.id;musicPane=key==='open-note-bar'?'notes':track?.rhythm?'track':track?.performance?'track':track?.clips.length?'sample':'track';if(key==='open-note-bar')musicExpanded=true;drawScoreWorkspace();return;}
    if(musicBusy||exporting||sequenceLoading)return;
    if(key==='music-undo'||key==='music-redo'){resetMusicHistory();const from=key==='music-undo'?musicUndo:musicRedo,to=key==='music-undo'?musicRedo:musicUndo;if(!from.length)return;to.push(musicSession());const next=from.pop();stop();project.musicSession=next;masterMetrics=null;chooseMusicTrack(next);mark();drawScoreWorkspace();return;}
    if(key==='load-original'){if(musicSession().tracks.length&&!confirm('Replace the current music session with the editable Midnight Mas production?'))return;const next=midnightMas();chooseMusicTrack(next);musicSection=0;musicCursor=0;project.title=caribbeanOriginalTitle;$('title').textContent=project.title;musicPane='track';commitMusic(next);status('Midnight Mas · original editable 16-track production');return;}
    if(key==='session-save'){const document={format:'lightek.music-session',version:1,title:project.title,session:musicSession()};await download(new Blob([JSON.stringify(document)],{type:'application/json'}),musicFilename(project.title)+'.ltkmusic');return;}
    if(key==='select-section'){const index=Number(value),sec=getSection(musicSession(),index);musicSection=index;musicCursor=sec.from;pianoBar=Math.floor(musicSession().markers[index].beat/4);pianoNote=null;drawScoreWorkspace();return;}
    if(key==='record-stop'||key==='record-cancel'){
      const take=recordingTake;if(!take)return;recordingTake=null;musicBusy=true;
      try{if(key==='record-cancel'){await take.capture.cancel();status('Recording discarded');return;}
        const file=await take.capture.finish(),a=await importMusicFile(file);
        if(project!==take.project)throw Error('The recording project changed; take discarded.');
        const s=musicClone();addRecording(s,a);s.tracks[s.tracks.length-1].clips[0].start=take.cursor;chooseMusicTrack(s);commitMusic(s);status('Recorded take added to its own track');
      }finally{musicBusy=false;drawScoreWorkspace();}return;
    }
    if(key==='record-start'){
      if(recordingTake)return;const current=project,cursor=musicCursor;stop();musicBusy=true;
      try{const capture=await beginRecording();if(project!==current||tab!=='Music'){await capture.cancel();return;}recordingTake={capture,project,cursor};drawScoreWorkspace();status('Recording locally · maximum two minutes');}
      finally{musicBusy=false;}return;
    }
    if(key==='piano-prev'||key==='piano-next'){pianoBar=Math.max(0,Math.min(299,pianoBar+(key==='piano-next'?1:-1)));pianoNote=null;drawScoreWorkspace();return;}
    const current=project,revision=projectRevision,s=musicClone();let {track,clip,asset}=musicSelection(s);
    const still=()=>project===current&&projectRevision===revision&&!exporting;
    if(key==='rhythm-add'){
      const p=copyRhythm(currentRhythm(s));if(!hasRhythm(p))throw Error('Place at least one audible drum hit first.');
      const beat=Math.round(musicCursor*(s.tempo??90)/60*4)/4;const t=newRhythmTrack(p,beat,'Rhythm '+(s.tracks.filter(t=>t.rhythm).length+1));s.tracks.push(t);delete s.rhythmDraft;chooseMusicTrack(s);rhythmEditTrack=t.id;musicPane='beat';commitMusic(s);status('Editable rhythm added to song — no audio bounce needed');return;
    }
    if(key==='clear-notes'||key==='clear-bar'){if(!track?.performance)return;if(key==='clear-notes'){if(track.performance.notes.length&&!confirm('Clear all notes from this instrument?'))return;track.performance.notes=[];}else track.performance.notes=track.performance.notes.filter(n=>n.beat<pianoBar*4||n.beat>=(pianoBar+1)*4);pianoNote=null;commitMusic(s);return;}
    if(key==='freeze-track'&&track?.performance){
      if(!track.performance.notes.length)throw Error('No notes to convert.');
      if(!confirm('Convert this instrument performance to an audio track? You can undo this.'))return;
      musicBusy=true;try{const only={...s,tracks:[track],markers:undefined,lengthBeats:undefined},duration=sessionSeconds(only);if(duration>125)throw Error('Convert a shorter performance (up to 125 seconds).');const sound=await renderMusicSession(s,{duration,onlyTrack:track.id}),{blob}=musicWav(sound);const a=await importMusicFile(new File([blob],musicFilename(track.name)+' audio.wav',{type:'audio/wav'}));if(!still())return;s.sources.push(a);track.clips=[newClip(a)];delete track.performance;delete track.fx;delete track.automation;Object.assign(track,{gainDb:0,pan:0,low:0,mid:0,high:0,compress:false});musicClip=track.clips[0].id;musicPane='sample';commitMusic(s);status('Converted to editable audio; undo restores the instrument performance');}finally{musicBusy=false;}return;
    }
    if(key==='marker-add'){const name=$('music-section-name').value.trim(),beat=Math.round(musicCursor*(s.tempo??90)/60*4)/4;if(!name)throw Error('Name the arrangement section.');if(beat*60/(s.tempo??90)>=sessionSeconds(s))throw Error('Place the marker within the arrangement.');s.markers??=[];const existing=s.markers.findIndex(m=>m.beat===beat);if(existing>=0)s.markers[existing].name=name;else s.markers.push({beat,name});s.markers.sort((a,b)=>a.beat-b.beat);musicSection=s.markers.findIndex(m=>m.beat===beat);commitMusic(s);return;}
    if(key==='marker-delete'){if(!s.markers?.length)return;s.markers.splice(musicSection,1);musicSection=Math.max(0,Math.min(musicSection,s.markers.length-1));commitMusic(s);return;}
    if(key==='auto-point'&&track){setAutomationPoint(track,$('music-auto-key').value,Number($('music-auto-beat').value),Number($('music-auto-value').value));commitMusic(s);return;}
    if(key==='auto-remove'&&track){const [k,beat]=value.split(':');track.automation[k]=track.automation[k].filter(p=>p.beat!==Number(beat));commitMusic(s);return;}
    if(key==='duplicate-track'&&track){const copy={...track,id:id(),name:(track.name+' copy').slice(0,100),clips:track.clips.map(c=>({...c,id:id()})),...(track.rhythm?{rhythm:{...track.rhythm,pattern:copyRhythm(track.rhythm.pattern)}}:{}),...(track.performance?{performance:{...track.performance,notes:track.performance.notes.map(n=>({...n,id:id()}))}}:{})};s.tracks.push(copy);chooseMusicTrack(s);commitMusic(s);return;}
    if(key==='track-toggle'){const t=s.tracks.find(t=>t.id===value),field=target.dataset.field;if(t&&['mute','solo'].includes(field)){t[field]=!t[field];commitMusic(s);}return;}
    if(key==='assign-instrument'||key==='instrument-track'){
      musicInstrument=$('music-instrument-patch')?.value??musicInstrument;const fresh=newInstrumentTrack(musicInstrument);
      if(key==='assign-instrument'){
        if(!track)throw Error('Select or add an empty track first.');
        if(track.clips.length||track.rhythm)throw Error('Keep audio and rhythms on their own tracks. Add an empty instrument track instead.');
        const previous=track.performance,old=getPatch(previous?.patch),patch=getPatch(musicInstrument);
        track.performance={...fresh.performance,notes:(previous?.notes??[]).map(n=>{const next={...n};if(old?.instrument!==patch?.instrument)delete next.articulation;return next;})};
        if(!previous?.notes.length)track.name=fresh.name;
      }else{s.tracks.push(fresh);chooseMusicTrack(s);}
      musicPane='performance';musicPreviewPatch=null;commitMusic(s);return;
    }
    if(key==='piano-cell'&&track?.performance){if(value){pianoNote=value;drawScoreWorkspace();return;}const n=newNote(Number(target.dataset.pitch),Number(target.dataset.beat));track.performance.notes.push(n);pianoNote=n.id;commitMusic(s);return;}
    if(key==='note-delete'&&track?.performance){track.performance.notes=track.performance.notes.filter(n=>n.id!==pianoNote);pianoNote=null;commitMusic(s);return;}
    if(key==='piano-copy'&&track?.performance){const start=pianoBar*4,notes=track.performance.notes.filter(n=>n.beat>=start&&n.beat<start+4);if(!notes.length)throw Error('This bar contains no notes.');if(track.performance.notes.some(n=>n.beat>=start+4&&n.beat<start+8))throw Error('Next bar already has notes.');track.performance.notes.push(...notes.map(n=>({...n,id:newNote(n.pitch,n.beat).id,beat:n.beat+4})));pianoBar++;pianoNote=null;commitMusic(s);return;}
    if(key==='audition-instrument'&&track?.performance){const note=track.performance.notes.find(n=>n.id===pianoNote)??newNote(60,0,1,.8);track.performance.notes=[{...note,beat:0,length:Math.min(2,note.length)}];track.clips=[];track.mute=false;track.solo=false;s.tracks=[track];stop();const attempt=musicAttempt;musicBusy=true;
      try{const play=await playMusicSession(s);if(!still()||attempt!==musicAttempt||tab!=='Music')play.stop();else musicPlayback=play;}finally{musicBusy=false;}return;}
    if(key==='add-track'){s.tracks.push(newTrack('Track '+(s.tracks.length+1)));chooseMusicTrack(s);commitMusic(s);return;}
    if(key==='remove-track'&&track){s.tracks=s.tracks.filter(t=>t.id!==track.id);chooseMusicTrack(s);commitMusic(s);return;}
    if(key==='remove-clip'&&clip){track.clips=track.clips.filter(c=>c.id!==clip.id);musicClip=track.clips[0]?.id;commitMusic(s);return;}
    if(key==='split'&&clip){splitClip(s,track.id,clip.id,musicCursor);commitMusic(s);return;}
    if(key==='duplicate'&&clip){track.clips.push({...clip,id:id(),start:musicCursor});musicClip=track.clips[track.clips.length-1].id;commitMusic(s);return;}
    if(key==='label-stage'){
      stop();await openLabelStage(value,labelRequest,download,addChibi);return;
    }
    if(key==='label-arrange'){
      musicBusy=true;
      try{
        const {master}=await labelRequest({action:'get',id:value});
        const next=await arrangeLabel(s,master,id=>labelRequest({action:'get',id}));
        if(still()&&tab==='Music'){chooseMusicTrack(next);commitMusic(next);status('Added eight bars of editable sample clips.');}
      }finally{musicBusy=false;}
      return;
    }
    if(['catalog','save-master','preview-library','library-instrument','library-rhythm','extract-library'].includes(key)){
      musicBusy=true;try{
        const result=await labelRequest({action:'get',id:value}),m=result.master;
        const source={kind:'embedded',labelId:m.id,title:m.title,duration:m.duration,peaks:m.peaks,data:result.data};
        if(key==='save-master'){const ext=({'audio/mp4':'m4a','audio/mpeg':'mp3','audio/wav':'wav','audio/flac':'flac','audio/ogg':'ogg'})[m.mime]||'audio';const raw=await sourceBytes(source);await download(new Blob([raw],{type:m.mime}),musicFilename(m.title.replace(/\.[^.]+$/,''))+'.'+ext);return;}
        if(key==='preview-library'){stop();const attempt=musicAttempt;const audio=await decodeMusicSource(source);const playback=await playAudioBuffer(audio);if(!still()||attempt!==musicAttempt||tab!=='Music')playback.stop();else labelPreview=playback;return;}
        if(still()){
          if(key==='library-rhythm'){if(m.kind==='master'||m.duration>30)throw Error('Choose a sample or excerpt of 30 seconds or less.');const a={...source,id:id()};s.sources.push(a);installRhythmSample(s,a);}
          else if(key==='library-instrument'){if(m.kind==='master'||m.duration>4)throw Error('Trim a recording to four seconds before creating a playable sample.');const a={...source,id:id()};s.sources.push(a);s.tracks.push(newInstrumentTrack('custom',a,m.root??60));chooseMusicTrack(s);musicPane='performance';}
          else{addRecording(s,source);chooseMusicTrack(s);if(key==='extract-library'){const region=s.tracks[s.tracks.length-1].clips[0];region.out=Math.min(source.duration,4);musicPane='sample';}}
          commitMusic(s);}

      }finally{musicBusy=false;}return;
    }
    if(key==='pattern-track'){
      const bars=Number($('session-pattern-bars')?.value??4);
      musicBusy=true;try{
        status('Rendering the editable beat and instrument pattern…');
        const blob=await bouncePatternSource({...project,scorePattern:project.scorePattern??emptyPattern()},bars);
        const a=await importMusicFile(new File([blob],'Pattern '+bars+' bars.wav',{type:'audio/wav'}));
        if(still()){addRecording(s,a);const t=s.tracks[s.tracks.length-1],c=t.clips[0];c.start=musicCursor;validateSession(s);chooseMusicTrack(s);commitMusic(s);status('Rendered instrument pattern added to session');}
      }finally{musicBusy=false;}return;
    }
    if(!s.tracks.some(t=>t.clips.length||t.performance?.notes.length||hasRhythm(t.rhythm?.pattern)))throw Error('Add audio to the session first.');
    musicBusy=true;
    try{
      if(key==='preview-region'&&clip){stop();const attempt=musicAttempt,buffer=await extractMusicSample(asset,clip),pb=await playAudioBuffer(buffer);if(!still()||attempt!==musicAttempt||tab!=='Music')pb.stop();else labelPreview=pb;return;}
      if(['stem-library','track-sample'].includes(key)&&track){
        if(!track.clips.length&&!track.performance?.notes.length&&!hasRhythm(track.rhythm?.pattern))throw Error('This track has no recording or notes.');
        const from=key==='track-sample'?pianoBar*4*60/(s.tempo??90):0,duration=key==='track-sample'?Math.min(4,4*60/(s.tempo??90)):sessionSeconds(s);
        if(duration>120)throw Error('Select a shorter section for a reusable stem (up to 120 seconds).');
        const sound=await renderMusicSession(s,{from,duration,onlyTrack:track.id}),{blob}=musicWav(peakMatch(sound)),title=musicFilename(project.title+' '+track.name)+(key==='track-sample'?' bar '+(pianoBar+1):' solo')+'.wav',a=await importMusicFile(new File([blob],title,{type:'audio/wav'}));
        await labelRequest({action:'save',title:a.title,duration:a.duration,data:a.data,peaks:a.peaks,kind:key==='track-sample'?'sample':'stem',origin:{title:project.title,method:key==='track-sample'?'Actual solo excerpt':'Actual solo track'},root:60});
        musicLibraryTab='samples';labelLoaded=false;await refreshLabel();status('Reusable isolated track saved to local library');return;
      }
      if(key==='section-play'||key==='section-loop'||key==='section-bounce'){
        const section=getSection(s,musicSection),duration=(section.end??sessionSeconds(s))-section.from;if(duration<.01)throw Error('Section has no playable audio.');
        if(key==='section-bounce'){const sound=await renderMusicSession(s,{from:section.from,duration});const {blob}=musicWav(sound,{bits:24});await download(blob,musicFilename(project.title+'-'+section.name)+'.wav');return;}
        stop();const attempt=musicAttempt;status('Rendering selected section…');const play=await playMusicSession(s,section.from,null,{duration,loop:key==='section-loop'});
        if(!still()||attempt!==musicAttempt||tab!=='Music')play.stop();else{musicPlayback=play;status(key==='section-loop'?'Looping section':'Playing section');}return;
      }
      if(key==='play'){
        stop();const attempt=musicAttempt;status('Preparing local stereo playback…');
        const play=await playMusicSession(s,Math.min(musicCursor,Math.max(0,sessionSeconds(s)-.02)));
        if(!still()||attempt!==musicAttempt||tab!=='Music')play.stop();else{musicPlayback=play;status('Playing music session');}return;
      }
      if(key==='bounce'||key==='bounce24'||key==='stem'||key==='analyze'){
        if(key==='stem'&&!track)throw Error('Select a track.');
        status('Rendering stereo WAV locally…');
        const audio=await renderMusicSession(s,{onlyTrack:key==='stem'?track.id:null});
        if(key==='analyze'){if(still()){masterMetrics=analyzeMaster(audio);drawScoreWorkspace();status('Mix analysis complete');}return;}
        const {blob,peak}=musicWav(audio,{bits:key==='bounce24'?24:16});if(await download(blob,musicFilename(key==='stem'?track.name:project.title)+(key==='stem'?'-Stem.wav':'-Music-Master.wav')))status(peak>1?'WAV saved · clipping detected; reduce master gain before final bounce.':'Stereo WAV saved');return;
      }
      if(['sample','sample-patch','sample-library','sample-instrument','preview-extraction','extract-sample'].includes(key)&&clip){
        const root=Number($('session-root')?.value??60),channel=$('session-sample-channel')?.value??'kick';
        if(key==='sample-instrument'&&((clip.out-clip.in)/clip.rate>4||!Number.isInteger(root)||root<0||root>127))throw Error('Select a region of four seconds or less for a playable instrument.');if(key==='sample-patch'&&(clip.out-clip.in)/clip.rate>30)throw Error('Trim to 30 seconds for a rhythm sample.');
        const method=$('music-extraction')?.value??'original';
        if(['preview-extraction','extract-sample'].includes(key)&&((clip.out-clip.in)/clip.rate>30))throw Error('Trim to 30 seconds or less for sample extraction.');
        const raw=await extractMusicSample(asset,clip),sound=['preview-extraction','extract-sample','sample-instrument'].includes(key)?peakMatch(await isolateExcerpt(raw,method)):raw,{blob}=musicWav(sound);
        if(key==='preview-extraction'){stop();const attempt=musicAttempt,pb=await playAudioBuffer(sound);if(!still()||attempt!==musicAttempt||tab!=='Music')pb.stop();else{labelPreview=pb;status('Playing '+extractionNames[method]);}return;}
        if(key==='extract-sample'){
          const title=musicFilename(asset.title.replace(/\.[^.]+$/,''))+' '+extractionNames[method]+'.wav',a=await importMusicFile(new File([blob],title,{type:'audio/wav'}));
          await labelRequest({action:'save',title:a.title,duration:a.duration,data:a.data,peaks:a.peaks,kind:'sample',root,origin:{title:asset.title,method:extractionNames[method]}});
          musicLibraryTab='samples';labelLoaded=false;await refreshLabel();status('Derived excerpt saved to sample library');return;
        }
        if(key==='sample'){await download(blob,musicFilename(asset.title.replace(/\.[^.]+$/,''))+'-Sample.wav');return;}
        if(key==='sample-instrument'){const a=await importMusicFile(new File([blob],musicFilename(asset.title.replace(/\.[^.]+$/,''))+'-Sample.wav',{type:'audio/wav'}));if(!still())return;s.sources.push(a);s.tracks.push(newInstrumentTrack('custom',a,root));chooseMusicTrack(s);musicPane='performance';commitMusic(s);status('New playable instrument created from selected audio');return;}
        if(key==='sample-library'){
          const file=new File([blob],musicFilename(asset.title.replace(/\.[^.]+$/,''))+'-Sample.wav',{type:'audio/wav'}),a=await importMusicFile(file);
          await labelRequest({action:'save',title:a.title,duration:a.duration,data:a.data,peaks:a.peaks,kind:'sample',root,origin:{title:asset.title,method:'Full-mix excerpt'}});
          musicLibraryTab='samples';labelLoaded=false;await refreshLabel();status('Region saved to reusable local sample library');return;
        }
        const a=await importMusicFile(new File([blob],musicFilename(asset.title.replace(/\.[^.]+$/,''))+'-Rhythm.wav',{type:'audio/wav'}));if(!still())return;s.sources.push(a);installRhythmSample(s,a);commitMusic(s);status('Sample loaded in editable rhythm kit');return;
      }
    }finally{musicBusy=false;}
  }
  async function importAudioFiles(files,toLabel,intoTrack=false){
    if(musicBusy||exporting||sequenceLoading)return;
    musicBusy=true;const current=project,revision=projectRevision,s=musicClone(),kind=$('label-kind')?.value??'master';
    try{
      for(const file of files){status('Reading '+file.name+' locally…');const a=await importMusicFile(file);
        if(toLabel){const {master}=await labelRequest({action:'save',title:a.title,duration:a.duration,data:a.data,peaks:a.peaks,kind});a.labelId=master.id;}
        if(!toLabel){if(intoTrack){const t=s.tracks.find(t=>t.id===musicTrack);if(!t||t.performance||t.rhythm)throw Error('Select an audio track.');s.sources.push(a);const start=Math.max(musicCursor,...t.clips.map(c=>c.start+(c.out-c.in)/c.rate));const c=newClip(a,start);t.clips.push(c);musicClip=c.id;}else addRecording(s,a);}
      }
      if(toLabel){labelLoaded=false;await refreshLabel();status('Recordings saved to private local music label');}
      else if(project===current&&revision===projectRevision&&!exporting){if(!intoTrack)chooseMusicTrack(s);else musicPane='sample';commitMusic(s);}
    }finally{musicBusy=false;}
  }
  function musicField(input){
    const key=input.dataset.musicField;if(!input.validity.valid)throw Error('Value outside allowed range.');if(key==='piano-bar'||key==='piano-octave'){if(key==='piano-bar')pianoBar=Number(input.value)-1;else pianoOctave=Number(input.value);pianoNote=null;drawScoreWorkspace();return;}if(key==='cursor'){musicCursor=Number(input.value)||0;drawScoreWorkspace();return;}
    const resumeRhythm=key==='session-tempo'&&rhythmPreviewWanted,s=musicClone(),{track,clip}=musicSelection(s),number=Number(input.value),value=input.type==='checkbox'?input.checked:number;
    if(key==='session-tempo')s.tempo=number;
    else if(['lengthBeats','tail'].includes(key))s[key]=number;
    else if(key.startsWith('fx-')&&track){const k=key.slice(3);track.fx??=defaultTrackFX();if(!(k in track.fx))return;track.fx[k]=number;}
    else if(key.startsWith('master-')){const k=key.slice(7);s.mastering??=defaultMastering();if(!(k in s.mastering))return;s.mastering[k]=value;}
    else if(key==='instrument-patch'&&track?.performance){track.performance.patch=input.value;for(const n of track.performance.notes)if(n.articulation&&!articulations(input.value).some(a=>a.id===n.articulation))delete n.articulation;}
    else if(key.startsWith('note-')&&track?.performance){const n=track.performance.notes.find(n=>n.id===pianoNote);if(!n)return;const k=key.slice(5);if(k==='articulation'){if(input.value)n.articulation=input.value;else delete n.articulation;}else n[k]=number;}
    else if(key==='track-name'&&track)track.name=input.value.trim()||'Audio track';
    else if(['gainDb','pan','low','mid','high','mute','solo','compress'].includes(key)&&track)track[key]=value;
    else if(['start','in','out','rate','clip-gain','fadeIn','fadeOut'].includes(key)&&clip){clip[key==='clip-gain'?'gainDb':key]=value;if(['in','out','rate'].includes(key)){const len=(clip.out-clip.in)/clip.rate;clip.fadeIn=Math.min(clip.fadeIn,Math.max(0,len));clip.fadeOut=Math.min(clip.fadeOut,Math.max(0,len-clip.fadeIn));}}
    else if(key==='add-source'&&track&&input.value){if(track.performance||track.rhythm)throw Error('Add recordings to audio tracks; use the sampler for instruments or rhythm.');const a=s.sources.find(a=>a.id===input.value);if(!a)return;track.clips.push(newClip(a,musicCursor));musicClip=track.clips[track.clips.length-1].id;}
    else if(['masterDb','pictureEnabled','pictureOffset'].includes(key))s[key]=value;else return;
    commitMusic(s);if(resumeRhythm)startRhythmPreview().catch(report);
  }

  function gridPanel(grid,bpm,start){
    const choice=(label,key,values,value)=>'<label>'+label+'<select aria-label="'+label+'" data-grid-field="'+key+'">'+
      values.map(([v,name])=>option(v,name,value)).join('')+'</select></label>';
    const number=(label,key,value,min,max)=>`<label>${label}<input data-grid-field="${key}" type="number" value="${value}" min="${min}" max="${max}" step="1"></label>`;
    const anchor=gridAnchor(bpm,start);
    return `<section class="voice-rack-card" aria-label="Vocal rhythm and MIDI grid">
      <h3>Vocal Rhythm &amp; MIDI Grid</h3>
      <label class="rack-switch"><input type="checkbox" data-grid-field="enabled" ${grid.enabled?'checked':''}> Use beat grid</label>
      ${grid.enabled?`<div class="voice-grid-toolbar">
        ${choice('Grid steps','size',[[16,'16'],[32,'32']],grid.size)}
        ${number('Phrase steps','length',grid.length,1,grid.size)}
        ${choice('Source tonic','root',noteNames.map((name,i)=>[i,name]),grid.root)}
        ${choice('Scale lock','scale',[['chromatic','Chromatic'],['major','Major'],['minor','Minor'],['pentatonic','Major pentatonic']],grid.scale)}
        ${choice('Paint tool','tool',[['pitch','Pitch'],['sustain','Sustain'],['rate','Rate'],['erase','Erase']],gridTool)}
        ${number('Rate brush (%)','brush',gridBrush,50,150)}
      </div>
      <p class="voice-grid-time">${bpm} BPM · 1/16 · Starts at ${anchor.start.toFixed(3)} s · ${(grid.length*anchor.unit).toFixed(3)} s phrase</p>
      <div class="voice-grid-scroll"><canvas id="voice-midi-grid" aria-label="Vocal MIDI grid" aria-describedby="voice-grid-help" tabindex="0" style="min-width:${57+grid.size*26}px">Vocal MIDI grid</canvas></div>
      <p id="voice-grid-help">Drag to paint. Sustain holds a note and stretches its source audio. Rate accents redistribute time within the phrase. Keyboard arrows select a cell, Enter paints, and Delete erases. Notes shift from the source tonic.</p>
      <output id="voice-grid-announcement" class="voice-grid-announcement" aria-live="polite"></output>`:''}
    </section>`;
  }

  function changeVocalGrid(input){
    const line=selectedLine();
    if(!line||!input.validity.valid||exporting||sequenceLoading)return;
    const key=input.dataset.gridField;
    if(key==='tool'){gridTool=input.value;return;}
    if(key==='brush'){if(Number.isInteger(input.valueAsNumber))gridBrush=input.valueAsNumber;return;}
    const take=activeTake(line),rack=structuredRack(effectiveRack(line));
    const dry=line.takes.find(candidate=>candidate.id===take?.rackSource)??take;
    const grid=rack.grid??blankVocalGrid(dry?.duration,project.bpm);
    if(key==='enabled')grid.enabled=input.checked;
    else if(key==='size'){
      const size=Number(input.value);
      grid.size=size;grid.length=Math.min(grid.length,size);
      grid.rates=Array.from({length:size},(_,i)=>grid.rates[i]??100);
      grid.notes=grid.notes.filter(note=>note.at<size).map(note=>({...note,length:Math.min(note.length,size-note.at)}));
    }else if(key==='length'){
      if(!Number.isInteger(input.valueAsNumber)){drawVoiceRack();return;}
      grid.length=input.valueAsNumber;
    }else if(key==='root')grid.root=Number(input.value);
    else if(key==='scale'){
      grid.scale=input.value;
      grid.notes=grid.notes.map(note=>({...note,pitch:snapPitch(note.pitch,grid.scale)}));
    }
    stop();line.voiceRack={...rack,grid};mark();drawVoiceRack();
    $('voice-rack-workspace').querySelector('[data-grid-field="'+key+'"]')?.focus();
  }

  function drawVoiceRack(){
    const active=tab==='Voice FX',workspace=$('voice-rack-workspace');
    workspace.hidden=!active;
    vocalGridView?.unmount();vocalGridView=null;
    document.querySelector('.workspace').classList.toggle('voice-rack-mode',active);
    if(!active)return;
    metalPreview?.hide();
    const line=selectedLine(),take=line&&activeTake(line),available=nativeRackAvailable();
    const rack=effectiveRack(line), step=rack.steps[rackStep];
    const dry=line?.takes.find(candidate=>candidate.id===take?.rackSource)??take;
    const grid=rack.grid??blankVocalGrid(dry?.duration,project.bpm);
    const control=(label,key,value,min,max,increment)=>`<label>${label}<input data-rack-field="${key}" type="number"
      value="${value}" min="${min}" max="${max}" step="${increment}"></label>`;
    const toggle=(label,key,checked)=>`<label class="rack-switch"><input data-rack-field="${key}" type="checkbox" ${checked?'checked':''}> ${label}</label>`;
    const controls=keys=>keys.map(key=>{
      const [label,min,max,increment]=rackValues[key];
      return control(label,key,rack[key],min,max,increment);
    }).join('');
    const disabled=!available||!take||rackBusy?'disabled':'';
    workspace.innerHTML=`<header class="plan-toolbar"><h2>Audio Effects &amp; Pitch Stepper</h2>
      <div class="plan-actions">${button('Preview effects','data-action="rack-preview" '+disabled)}
      ${button('Render as new take','data-action="rack-render" '+disabled)}</div></header>
      <div class="voice-rack-body">${!line?'<p>Add a dialogue clip to shape its voice.</p>':`
        <section class="voice-rack-card" aria-label="Dialogue source"><div class="voice-rack-fields">
          ${select('Dialogue line','rack-line',project.lines.map(item=>[item.id,item.text.slice(0,52)]),line.id)}
          ${select('Take','rack-take',[['','Silence'],...line.takes.map(item=>[item.id,item.label])],line.active??'')}
        </div>
        ${toggle('Apply rack to new Pocket TTS takes','enabled',rack.enabled)}
        ${available?'':'<p>Open the native Mac app to render this rack.</p>'}
        ${take?.rackSource?'<p>Selected take contains rendered effects.</p>':''}
        <div class="actions">${button('Reset rack','data-action="rack-reset" '+(rackBusy?'disabled':''))}
          ${take?.rackSettings?button('Recall take settings','data-action="rack-recall" '+(rackBusy?'disabled':'')):''}
          ${line.voiceRack&&characterRack(line)?button('Use Character Defaults','data-action="rack-character" '+(rackBusy?'disabled':'')):''}</div></section>
        <section class="voice-rack-card" aria-label="Vocal equalizer"><h3>Vocal EQ</h3>
          <div class="voice-rack-fields">${controls(['warmth','presence','air'])}</div></section>
        ${gridPanel(grid,project.bpm,line.start)}
        ${grid.enabled?'':`<section class="voice-rack-card" aria-label="Pitch and playback rate"><h3>Pitch &amp; rate</h3>
          <div class="voice-rack-fields">${controls(['pitch','range','rate'])}</div></section>
        <section class="voice-rack-card" aria-label="MIDI pitch and rate steps"><h3>Pitch stepper</h3>
          ${toggle('Automate pitch and rate','automation',rack.automation)}
          <div class="voice-rack-steps">${rack.steps.map((value,index)=>`<button type="button" data-action="rack-step-${index}"
            aria-pressed="${index===rackStep}"><strong>Step ${index+1}</strong><span>${value.pitch>0?'+':''}${value.pitch} st</span><span>${Math.round(value.rate*100)}%</span></button>`).join('')}</div>
          <div class="voice-rack-fields">${control('Step '+(rackStep+1)+' pitch','step-pitch',step.pitch,-12,12,1)}
            ${control('Step '+(rackStep+1)+' rate (%)','step-rate',Math.round(step.rate*100),50,150,1)}</div>
          <p>Steps divide the source take evenly. Step pitch adds to the base pitch, and step rate multiplies playback rate.</p>
        </section>`}`}</div>`;
    const canvas=workspace.querySelector('#voice-midi-grid');
    if(canvas&&line){
      const source=project;
      vocalGridView=mountVocalGrid(canvas,grid,{
        bpm:project.bpm,start:line.start,cursor:displayFrame()/fps,tool:()=>gridTool,brush:()=>gridBrush,
        commit(next){
          if(project!==source||selectedLine()!==line||exporting||sequenceLoading)return;
          stop();line.voiceRack={...structuredRack(effectiveRack(line)),grid:next};
          workspace.querySelector('[data-grid-field=length]').value=next.length;
          const timing=workspace.querySelector('.voice-grid-time');
          const {start,unit}=gridAnchor(project.bpm,line.start);
          timing.textContent=project.bpm+' BPM · 1/16 · Starts at '+start.toFixed(3)+' s · '+(next.length*unit).toFixed(3)+' s phrase';
          mark();
        },
        seek:jump,announce:value=>{workspace.querySelector('#voice-grid-announcement').textContent=value;}
      });
    }
  }

  function changeVoiceRack(input){
    const line=selectedLine(),key=input.dataset.rackField;
    if(!line||!key||exporting||sequenceLoading)return;
    if(!input.validity.valid||(input.type==='number'&&!Number.isFinite(input.valueAsNumber))){drawVoiceRack();return;}
    const rack=structuredRack(effectiveRack(line));
    if(key==='enabled'||key==='automation')rack[key]=input.checked;
    else if(key==='step-pitch')rack.steps[rackStep].pitch=input.valueAsNumber;
    else if(key==='step-rate')rack.steps[rackStep].rate=input.valueAsNumber/100;
    else if(Object.prototype.hasOwnProperty.call(rackValues,key))rack[key]=input.valueAsNumber;
    line.voiceRack=rack;mark();
    const step=workspaceStepButton();
    if(step){
      const value=rack.steps[rackStep];
      step.children[1].textContent=(value.pitch>0?'+':'')+value.pitch+' st';
      step.children[2].textContent=Math.round(value.rate*100)+'%';
    }
  }

  const structuredRack=rack=>({...rack,steps:rack.steps.map(step=>({...step})),...(rack.grid?{grid:copyGrid(rack.grid)}:{})});
  const workspaceStepButton=()=>$('voice-rack-workspace').querySelector('[aria-pressed=true][data-action^="rack-step-"]');
  const stockVoice=actor=>actor.voice??(actor.id==='nevaeh'?'warm':'deep');
  const pocketPreset=actor=>bibleForActor(project,actor.id)?.voice.preset
    ??(!activeBible(project)?actor.voicePreset:undefined)??(stockVoice(actor)==='warm'?'warm':'full');
  const savedVoice=actor=>project.seriesBibles?.assets[bibleForActor(project,actor)?.voice.reference]?.data;
  function setPocketPreset(actor,preset){
    const entry=bibleForActor(project,actor.id);
    if(entry)entry.voice.preset=preset;
    else if(!activeBible(project))actor.voicePreset=preset;
  }
  function voiceSource(actor){
    const voice=stockVoice(actor);
    const reference=references.get(actor.id)??savedVoice(actor.id);
    if(caps.customVoice)return reference?{voice,reference}:{voice,preset:pocketPreset(actor)};
    return {voice};
  }
  function characterRack(line){
    const saved=line&&bibleForActor(project,line.actor)?.voice;
    return saved?{...blankRack(),enabled:true,warmth:saved.warmth,presence:saved.presence,air:saved.air,
      pitch:saved.pitch,rate:saved.rate}:null;
  }
  function effectiveRack(line){
    return line?.voiceRack??characterRack(line)??blankRack();
  }
  function automaticRack(line,source){
    if(!source.reference&&!source.preset)return null;
    const rack=line.voiceRack??(nativeRackAvailable()?characterRack(line):null);
    return rack?.enabled&&rackHasEffects(rack)?structuredRack(rack):null;
  }

  async function makeRackTake(dry,buffer,rack,transcript,label,{align=true,bpm,start}={}){
    const plan=rack.grid?.enabled?vocalBeatPlan(rack.grid,bpm,start,Math.round(buffer.duration*gridHz)):null;
    const wav=await monoVoiceWav(buffer);
    const audio=await processRack(await toData(wav),rack,plan);
    const wet=await decode(audio);
    if(wet.duration>120||wet.duration<=0)throw new Error('The processed take must be under two minutes.');
    let timing={alignment:dry.alignment,cues:plan?retimeBeatCues(dry.cues,plan,dry.duration,wet.duration)
      :retimeMouthCues(dry.cues,dry.duration,wet.duration,rack)};
    if(align&&caps.rhubarb&&(plan||(dry.alignment==='rhubarb'&&rackSpeedChanges(rack)))){
      const blob=await fetch(audio).then(response=>response.blob());
      timing=await alignTake(blob,transcript,wet.duration);
      if(!timing.cues.length)throw new Error('Rhubarb could not align the processed take.');
    }
    return {id:id(),label,audio,duration:wet.duration,...timing,
      ...(dry.lipOffset!==undefined?{lipOffset:dry.lipOffset}:{}),
      ...(dry.source?{source:dry.source}:{}),rackSource:dry.id,rackSettings:rack};
  }

  async function voiceRackAction(key){
    if(key==='rack-open'){switchTab('Voice FX');return;}
    const line=selectedLine(),take=line&&activeTake(line);
    if(!line)return;
    if(key.startsWith('rack-step-')){
      rackStep=Number(key.slice(10));drawVoiceRack();workspaceStepButton()?.focus();return;
    }
    if(rackBusy)return;
    if(key==='rack-character'){
      delete line.voiceRack;mark();drawVoiceRack();return;
    }
    if(key==='rack-reset'||key==='rack-recall'){
      line.voiceRack=key==='rack-recall'&&take?.rackSettings?structuredRack(take.rackSettings):blankRack();
      mark();drawVoiceRack();return;
    }
    if(!take)return;
    const preview=key==='rack-preview',rack=structuredRack(effectiveRack(line));
    if(!preview&&line.takes.length>=12)throw new Error('This dialogue line already has 12 takes.');
    if(!rackHasEffects(rack))throw new Error('Adjust the rack or enable non-neutral automation first.');
    const current=project,dry=take.rackSource?line.takes.find(candidate=>candidate.id===take.rackSource):take;
    if(!dry)throw new Error('Open the source take to revise these rendered effects.');
    const revision=projectRevision,bpm=project.bpm,start=line.start;
    const transcript=dry.pin?.graph?.segments.filter(segment=>segment.kind==='speech').map(segment=>segment.text).join(' ')??line.text;
    stop();const attempt=playbackAttempt;
    rackBusy=true;drawVoiceRack();status(preview?'Rendering voice preview…':'Rendering voice effects…');
    try{
      // Unlock playback in the Preview click before waiting for the native worker.
      const audition=preview?await prepareVoiceAudition(rack.grid?.enabled?project:null):null;
      const wet=await makeRackTake(dry,await decode(dry.audio),rack,transcript,'Voice FX take '+(line.takes.length+1),{align:!preview,bpm,start});
      if(project!==current)return;
      if(revision!==projectRevision||selectedLine()!==line){
        status('Rack or take changed during rendering. Render again.');return;
      }
      if(exporting||sequenceLoading)return;
      if(!preview){
        if(line.takes.length>=12)throw new Error('This dialogue line already has 12 takes.');
        const bound=project.storyboard?.blocks.some(block=>!block.detached&&boardLineId(block.id)===line.id);
        if(bound&&dry.source==='storyboard'&&line.plannedDuration!==undefined&&wet.duration>line.plannedDuration+.001){
          throw new Error('The processed take exceeds this storyboard block. Extend the block or raise the playback rate.');
        }
        appendDialogueTakes(line,[wet]);mark();redraw();status('Voice FX take ready');
      }else if(tab==='Voice FX'&&attempt===playbackAttempt){
        const buffer=await decode(wet.audio);
        if(attempt!==playbackAttempt)return;
        const offset=rack.grid?.enabled&&time()>=start&&time()<start+buffer.duration?time()-start:0;
        const playback=audition(buffer,line.level??1,{offset,clipStart:start,scoreProject:rack.grid?.enabled?project:null});
        rackAudition=playback;publishIntelligenceActivity();
        $('play').setAttribute('aria-label','Pause');
        if(rack.grid?.enabled){
          const tick=()=>{
            if(rackAudition!==playback)return;
            const position=playback.position();
            if(position>=buffer.duration||start+position>=project.duration){stop();return;}
            seek((start+position)*fps);
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }else setTimeout(()=>{if(rackAudition===playback)stop();},buffer.duration*1000+60);
        status('Auditioning voice effects');
      }
    }finally{rackBusy=false;drawVoiceRack();}
  }

  function titleTypography(heading,title){
    const {picker,check}=stageUI(heading),t=title.style??defaultTitleStyle;
    return heading('Title typography',
      select('Title typeface','title-style-font',[['sans-serif','Sans serif'],['serif','Serif'],['monospace','Monospace']],t.font)+
      select('Title alignment','title-style-align',[['left','Left'],['center','Center'],['right','Right']],t.align)+
      check('Title italic','title-style-italic',t.italic)+
      '<div class="group">'+picker('Title text color','title-style-ink',t.ink)+
      picker('Title backing color','title-style-background',t.background)+picker('Title accent','title-style-accent',t.accent)+
      field('Headline size','title-style-size',t.size,18,100,1)+field('Detail size','title-style-detailSize',t.detailSize,12,72,1)+
      field('Title weight','title-style-weight',t.weight,100,900,100)+field('Title tracking','title-style-tracking',t.tracking,-5,24,1)+
      field('Title line gap','title-style-leading',t.leading,0,50,1)+field('Title X (%)','title-style-x',t.x,0,100,1)+
      field('Title Y (%)','title-style-y',t.y,0,100,1)+field('Title backing opacity (%)','title-style-opacity',t.opacity,0,100,1)+'</div>');
  }

  const chunkWorkspace=$('chunk-workspace'),selectedBlocks=new Set();
  let chunkJobs=[],chunkSettings=null,chunkBusy=false,chunkEpisode=null,chunkSignature='',chunkTimer;
  let chunkSeconds=3,chunkBackend=videoBackends[0][0];
  const batchQualities=new WeakMap();
  const chunkRequest=(command,data)=>api('chunks/'+command,JSON.stringify(data)).then(response=>response.json());
  const backendFor=key=>new VideoRenderBackend(key,chunkRequest);

  function chunkConfig(){
    return project.videoRender??={episodeId:id(),backend:chunkBackend,chunkSeconds,quality:'final',placed:[]};
  }

  async function pollChunks(){
    clearTimeout(chunkTimer);
    const source=project,key=source.videoRender?.episodeId;
    try{
      if(!key){
        if(chunkEpisode){chunkJobs=[];chunkEpisode=null;chunkSignature='';drawChunks();}
        return;
      }
      const response=await chunkRequest('list',{episodeId:key});
      if(project!==source)return;
      chunkEpisode=key;
      chunkJobs=response.jobs;
      let changed=false,replacedDraft=false;
      if(!exporting&&!sequenceLoading){
        for(const job of chunkJobs){
          if(job.status!=='completed'||source.videoRender.placed.includes(job.id))continue;
          if(placementProblem(source,job))continue;
          if(job.promotionOf&&source.shots.some(shot=>shot.id==='render-'+job.promotionOf&&shot.media?.id===job.promotionOf)){
            replacedDraft=true;
          }
          const next=placeRenderedClip(source,job);
          readProject(next);Object.assign(source,next);
          changed=true;
        }
      }
      const signature=JSON.stringify(chunkJobs.map(job=>[
        job.id,job.status,job.progress,job.backend,job.quality,job.archived,job.errorLog,job.physicsStatus,
        job.scheduled,job.promoted,source.videoRender.placed.includes(job.id)
      ]));
      if(changed){
        mark();timeline();seek(displayFrame());drawChunks();
        status(replacedDraft?'Final Render replaced its draft on Picture':'Rendered chunk added to Picture');
      }
      else if(signature!==chunkSignature)drawChunks();
      chunkSignature=signature;
    }catch(error){
      if(tab==='Chunks')report(error);
    }finally{
      clearTimeout(chunkTimer);
      chunkTimer=setTimeout(pollChunks,tab==='Chunks'||chunkJobs.some(job=>['queued','running'].includes(job.status))?850:2600);
    }
  }

  function drawChunks(){
    const active=tab==='Chunks';
    chunkWorkspace.hidden=!active;
    document.querySelector('.workspace').classList.toggle('chunks-mode',active);
    if(!active)return;
    metalPreview?.hide();
    chunkPreview.hide();
    const jobs=chunkEpisode===project.videoRender?.episodeId?chunkJobs.filter(job=>!job.archived):[];
    const mediaOnPicture=new Set(project.shots.map(shot=>shot.media?.id).filter(Boolean));
    const replacedDrafts=new Set(chunkJobs.filter(job=>job.promotionOf&&mediaOnPicture.has(job.id)).map(job=>job.promotionOf));
    const physicsStates={preparing:'Preparing physics proxies',baking:'Baking physics',baked:'Physics baked',reused:'Physics cache reused',failed:'Physics bake failed'};
    chunkWorkspace.innerHTML=`<header class="plan-toolbar"><h2>Chunked Render Queue</h2><div class="actions">
      <label>Queued quality<select data-queued-quality ${jobs.some(job=>job.status==='queued'&&!job.scheduled&&!job.promotionOf)?'':'disabled'}>
        <option value="" selected disabled>Set queued jobs…</option>
        ${chunkQualities.map(([key,label])=>option(key,label,'')).join('')}
      </select></label>
      ${button('Check queued inputs','data-action="chunks-check" '+(!jobs.some(job=>job.status==='queued')?'disabled':''))}
      ${button('Run Chunk Queue','data-action="chunks-run" '+(!jobs.some(job=>job.status==='queued')?'disabled':''))}
      ${button('Clear Completed','data-action="chunks-clear" '+(!jobs.some(job=>job.status==='completed')?'disabled':''))}
      ${button('Clear Physics Cache','data-action="chunks-clear-physics" '+(jobs.some(job=>job.status==='running')?'disabled':''))}
      ${button('Open Storyboard','data-tab="Storyboard"')}
    </div></header><div class="chunk-jobs">${jobs.length?jobs.map(job=>{
      const completed=job.status==='completed',placed=project.videoRender?.placed.includes(job.id);
      const placement=!completed?'':mediaOnPicture.has(job.id)?'Picture placed':replacedDrafts.has(job.id)?
        'Final Render on Picture':placed?'Picture clip removed':placementProblem(project,job)??'Ready for placement';
      const mutable=!job.scheduled&&['queued','failed','cancelled'].includes(job.status);
      const quality=job.quality??'final';
      const details=job.archived?'':job.errorLog;
      const physicsState=physicsStates[job.physicsStatus]||
        (job.physicsEnabled&&job.backend==='headless_blender'&&job.status==='queued'?'Physics queued':'');
      return `<article class="storyboard-block chunk-job" data-chunk-id="${escapeHTML(job.id)}">
        <header><h3>${escapeHTML(job.camera.name)} · Chunk ${job.chunkIndex+1}</h3>
          <span><strong class="chunk-quality-badge ${quality}">${quality==='draft'?'DRAFT':'FINAL'}</strong>
            ${format(job.startFrame/fps)} – ${format(job.endFrame/fps)}</span></header>
        <label>Chunk quality<select aria-label="Chunk quality" data-chunk-quality ${mutable&&!job.promotionOf?'':'disabled'}>
          ${chunkQualities.map(([key,label])=>option(key,label,quality)).join('')}
        </select></label>
        <label>Chunk backend<select aria-label="Chunk backend" data-chunk-backend ${mutable?'':'disabled'}>
          ${videoBackends.map(([key,label])=>option(key,label,job.backend)).join('')}
        </select></label>
        <progress value="${job.progress}" max="1" aria-label="Render progress"></progress>
        <p class="storyboard-state">${escapeHTML(job.status)} · ${Math.floor(job.progress*100)}%
          ${job.resolution?' · '+job.resolution.join(' × '):''}
          ${job.renderer?' · '+(job.renderer==='eevee'?'EEVEE':'Cycles CPU'):''}
          ${physicsState?' · '+physicsState:''}
          ${completed?' · '+escapeHTML(placement):''}</p>
        ${details?`<pre>${escapeHTML(details)}</pre>`:''}
        <div class="actions">
        ${job.status==='queued'?button('Run Chunk','data-action="chunks-start"'):''}
        ${['queued','running'].includes(job.status)?button('Cancel Chunk','data-action="chunks-cancel"'):''}
        ${['failed','cancelled'].includes(job.status)?button('Retry Chunk','data-action="chunks-retry"'):''}
        ${completed&&quality==='draft'&&!job.promoted?button('Promote to Final','data-action="chunks-promote"'):''}
        ${completed?button('Save Chunk MP4','data-action="chunks-download"'):''}
        </div></article>`;
    }).join(''):'<p>Choose blocks in Storyboard to queue their video chunks.</p>'}</div>`;
  }

  function chunkPanel(heading){
    const config=project.videoRender??{backend:chunkBackend,chunkSeconds};
    const info=chunkSettings;
    const readiness={ready:'Add-on bridge ready',blender_missing:'Blender missing',
      standalone:'Standalone mode (local-mac)',addon_missing:'Lightek Studio add-on missing',incompatible_version:'Incompatible Blender or add-on version'};
    const bridge=info?.bridge;
    return heading('Chunk render settings',
      select('Project video backend','chunks-projectBackend',videoBackends,config.backend)+
      select('Project render quality','chunks-projectQuality',chunkQualities,config.quality??'final')+
      field('Seconds per chunk','chunks-seconds',config.chunkSeconds,1,6,1)+
      (info?.guidedBlenderSetup?'<div class="actions">'+button('Blender & Add-on Setup','data-action="blender-setup"')+'</div>':
        '<label>Blender executable<input id="chunk-blender-path" value="'+escapeHTML(info?.blender??'')+
        '" placeholder="Auto-discover Blender"></label><div class="actions">'+button('Save Blender Path','data-action="chunks-settings"')+'</div>')+
      '<div class="actions">'+button('Refresh Worker Status','data-action="chunks-refresh"')+'</div>'+
      '<p>'+escapeHTML(info?(info.blender?'Blender executable found':'Blender unavailable')+' · '+
        (info.worker||'AI worker unconfigured')+' · '+(info.ffmpeg?'FFmpeg ready':'FFmpeg required'):'Checking render workers…')+'</p>'+
      (bridge?'<p>'+escapeHTML((readiness[bridge.state]??bridge.state)+
        (bridge.state==='ready'?' · Blender '+bridge.blender_version.join('.')+' · Add-on '+bridge.addon_version.join('.'):
          ' · Standalone mode available ('+bridge.fallback+')'))+'</p>':'')+
      '<p>One chunk runs at a time. AI jobs use the locally configured command or HTTP worker.</p>');
  }

  async function refreshChunkSettings(data={}){
    chunkSettings=await chunkRequest('settings',data);
    if(tab==='Chunks')drawPanel();
  }

  async function chunksAction(key,idValue){
    if(key==='refresh'){await refreshChunkSettings();return;}
    if(key==='settings'){await refreshChunkSettings({blender:$('chunk-blender-path').value.trim()});return;}
    const episodeId=project.videoRender?.episodeId;
    if(!episodeId)return;
    const job=chunkJobs.find(job=>job.id===idValue&&job.episodeId===episodeId);
    if(key==='check'){
      const plan=await chunkRequest(key,{episodeId});
      if(!plan.ready)throw Error(plan.jobs.filter(x=>!x.ready).map(x=>x.id.slice(0,8)+' · '+x.reason).join('\n'));
      status(plan.jobs.length+' queued chunks have their saved inputs and configured workers.');
    }else if(key==='clear-physics'){
      await chunkRequest(key,{episodeId});
      status('Physics cache cleared');
    }else if(key==='run'||key==='clear')await chunkRequest(key,{episodeId});
    else if(job&&key==='promote'){
      await chunkRequest('promote',{episodeId,id:job.id});
      status('Final Render queued');
    }else if(job&&key==='cancel')await backendFor(job.backend).cancelChunk(job.id,episodeId);
    else if(job&&(key==='retry'||key==='start'))await backendFor(job.backend).renderChunk(job);
    else if(job&&key==='download'){
      const response=await authenticatedChunkMedia('/api/chunk-media/'+episodeId+'/'+job.id+'/clip.mp4');
      await download(await response.blob(),cleanName(job.sceneTitle)+'-'+(job.quality==='draft'?'Draft':'Final')+
        '-Chunk-'+job.id.slice(0,8)+'.mp4');
    }
    await pollChunks();
  }

  async function queueStoryboardVideo(selection){
    if(chunkBusy||exporting||sequenceLoading)return;
    const source=project;
    chunkConfig();mark();
    const snapshot=JSON.parse(JSON.stringify(source));
    chunkBusy=true;
    status('Preparing storyboard render inputs…');
    try{
      const batch=await planChunks(snapshot,selection?new Set(selection):null,{id,makeAudio:makeMix,toData,quality:batchQualities.get(source)});
      if(source!==project)return;
      await chunkRequest('add',batch);
      switchTab('Chunks');await refreshChunkSettings();await pollChunks();
      status(batch.jobs.length+' storyboard video chunks queued');
    }finally{chunkBusy=false;}
  }

  const boardWorkspace=$('storyboard-workspace'),boardGrid=$('storyboard-grid');
  const boardJobs=new WeakMap();
  const boardDirector=$('storyboard-director');
  const modelBridge=window.webkit?.messageHandlers?.storyboardModel;
  let boardDirectorDraft,boardDirectorBusy=false;
  const pendingBoardModels=new Map();
  window.lightekStoryboardModelResult=(request,result)=>{
    const pending=pendingBoardModels.get(request);
    if(!pending)return;
    pendingBoardModels.delete(request);
    clearTimeout(pending.timeout);
    if(result?.error)pending.reject(new Error(result.error));
    else if(!result?.plan)pending.reject(new Error('The configured model returned no shot list.'));
    else pending.resolve(result.plan);
  };
  function boardModel(context){
    return new Promise((resolve,reject)=>{
      const request=id();
      const timeout=setTimeout(()=>{
        pendingBoardModels.delete(request);
        reject(new Error('The configured model took too long. Generate with Studio rules instead.'));
      },60000);
      pendingBoardModels.set(request,{resolve,reject,timeout});
      try{modelBridge.postMessage({request,context});}
      catch(error){clearTimeout(timeout);pendingBoardModels.delete(request);reject(error);}
    });
  }
  $('board-director-approach').innerHTML=Object.entries(directorApproaches)
    .map(([key,label])=>option(key,label,'comedy')).join('');
  $('board-director-engine').options[1].disabled=!modelBridge;

  function drawBoardDirector(){
    const mode=$('board-director-mode').value,source=$('board-director-source');
    source.options[2].disabled=mode!=='redirect';
    if(mode!=='redirect'&&source.value==='board')source.value='input';
    $('board-director-source-label').hidden=mode==='concept';
    $('board-director-input-label').hidden=mode!=='concept'&&source.value!=='input';
    $('board-director-input').placeholder=mode==='concept'?'Enter a scene premise':'Paste screenplay action and dialogue';
    const draft=boardDirectorDraft?.project===project?boardDirectorDraft:null;
    const available=draft?.revision===projectRevision&&!boardDirectorBusy;
    boardDirector.querySelector('[data-board-action=director-generate]').disabled=boardDirectorBusy;
    boardDirector.querySelector('[data-board-action=director-apply]').disabled=!available||
      (!draft.current&&Boolean(project.storyboard?.blocks.length));
    boardDirector.querySelector('[data-board-action=director-append]').disabled=!available||
      (project.storyboard?.blocks.length??0)+draft.blocks.length>storyboardLimit;
    $('board-director-status').textContent=boardDirectorBusy?'Generating shot list…':!draft?'':!available?
      'Project changed. Generate a fresh shot list.':
      draft.blocks.length+' beats · '+format(draft.blocks.reduce((sum,block)=>sum+block.frames,0)/fps)+
        (draft.profile?' · '+activeBible(project).name:'');
    const profile=activeBible(project);
    $('board-director-preview').innerHTML=draft&&available?draft.blocks.map(block=>{
      const direction=block.director,camera=boardCamera(block);
      const cast=profile?taggedBibleEntries(profile,block).map(entry=>entry.identity.name).join(', '):'';
      const subject=project.actors.find(actor=>actor.id===camera.target)?.name??'Whole set';
      return '<li><strong>'+escapeHTML(camera.name+' · '+camera.focal+' mm · '+format(block.frames/fps))+'</strong>'+
        (block.detached?'<p>Detached block kept as written.</p>':direction?
          '<p>'+escapeHTML(directorMoves[direction.move]+' · '+subject+(cast?' · '+cast:''))+'</p>'+
          '<p>'+escapeHTML(direction.mood+' '+direction.continuity)+'</p>':'')+
        '<p>'+escapeHTML([block.text,block.action,direction?.cues].filter(Boolean).join(' '))+'</p></li>';
    }).join(''):'';
  }

  async function boardDirectorAction(action){
    if(boardDirectorBusy)return;
    if(action!=='director-generate'){
      const draft=boardDirectorDraft;
      if(draft?.project!==project||draft.revision!==projectRevision)throw new Error('Generate a fresh shot list first.');
      const next=applyDirectorDraft(project,draft,action==='director-append',displayFrame(),id);
      readProject({...project,storyboard:next});
      project.storyboard=next;
      boardDirectorDraft=null;mark();drawStoryboard();drawPanel();
      status('Director coverage saved to Storyboard');
      return;
    }
    const mode=$('board-director-mode').value;
    const options={mode,source:mode==='concept'?'input':$('board-director-source').value,
      approach:$('board-director-approach').value,input:$('board-director-input').value,planScene:outlineIndex};
    const source=project,revision=projectRevision,provider=$('board-director-engine').value;
    boardDirectorDraft=null;boardDirectorBusy=true;drawBoardDirector();
    const inputs=boardDirector.querySelectorAll('select,textarea');
    for(const input of inputs)input.disabled=true;
    let failure='';
    try{
      const local=draftDirectorBoard(source,options);
      const plan=provider==='model'&&modelBridge?await boardModel(local.context):null;
      if(project!==source||revision!==projectRevision){
        throw new Error('Project changed. Generate a fresh shot list.');
      }
      boardDirectorDraft={...(plan?draftDirectorBoard(source,options,plan):local),project:source,revision};
    }catch(error){
      failure=error.message;
      throw error;
    }finally{
      boardDirectorBusy=false;
      for(const input of inputs)input.disabled=false;
      drawBoardDirector();
      if(failure)$('board-director-status').textContent=failure;
    }
  }

  boardDirector.addEventListener('input',event=>{
    if(!event.target.matches('select,textarea'))return;
    boardDirectorDraft=null;
    drawBoardDirector();
  });
  let dialogueQueue=Promise.resolve();

  function boardStatus() {
    const board=project.storyboard;
    if(!board||tab!=='Storyboard')return;
    const jobs=boardJobs.get(project);
    const spans=boardSpans(board);
    for(const [i,card] of [...boardGrid.children].entries()){
      const span=spans[i];
      if(!span)break;
      const {block,from,to}=span;
      const job=jobs?.get(block.id);
      const line=boundBlock(project,{block,from},fps);
      const task=card.querySelector('[data-board-action=queue]');
      card.querySelector('.storyboard-time').textContent=format(from/fps)+' – '+format(to/fps);
      const take=line&&activeTake(line);
      const actionShot=!readyBlock(block)&&block.director&&project.shots.some(shot=>shot.id===boardShotId(block.id)&&shot.start===from/fps);
      card.querySelector('.storyboard-state').textContent=job?.message??(
        block.detached?'Detached from timeline':take?.alignment==='rhubarb'&&take.source==='storyboard'?'Dialogue and Rhubarb ready':line||actionShot?'On timeline':'Draft');
      const actor=project.actors.find(actor=>actor.id===block.actor);
      const preset=card.querySelector('[data-board-field=voice-preset]');
      preset.value=actor?pocketPreset(actor):'warm';
      preset.disabled=!actor||Boolean(activeBible(project)&&!bibleForActor(project,actor.id));
      const reference=references.has(block.actor);
      card.querySelector('.storyboard-reference').textContent=reference
        ?'Voice reference loaded':savedVoice(block.actor)?'Override saved voice reference':'Optional voice reference';
      card.querySelector('[data-board-field=reference]').disabled=!actor;
      card.querySelector('[data-board-action=clear-reference]').hidden=!reference;
      card.querySelector('[data-board-action=locate]').disabled=!line;
      task.disabled=!readyBlock(block)||Boolean(job&&job.state!=='failed');
    }
  }

  function drawStoryboard() {
    const active=tab==='Storyboard';
    boardWorkspace.hidden=!active;
    document.querySelector('.workspace').classList.toggle('storyboard-mode',active);
    if(!active)return;
    metalPreview?.hide();
    drawBoardDirector();
    const blocks=project.storyboard?.blocks??[],profile=activeBible(project);
    const rigs=[['','Select cast rig'],...project.actors.map(actor=>[actor.id,actor.name])];
    const presets=Object.entries(storyboardShots).map(([key,shot])=>[key,shot.name]);
    const picker=(label,key,choices,value)=>'<label>'+label+'<select aria-label="'+label+'" data-board-field="'+key+'">'+
      choices.map(([id,name])=>option(id,name,value)).join('')+'</select></label>';
    boardGrid.innerHTML=blocks.length?blocks.map((block,index)=>`
      <article class="storyboard-block" data-board-block="${escapeHTML(block.id)}" aria-labelledby="board-heading-${index}">
        <header><h3 id="board-heading-${index}">Scene block ${index+1}</h3><span class="storyboard-time"></span></header>
        <div class="storyboard-fields">
          ${picker('Character rig','actor',rigs,block.actor)}
          ${picker('Camera shot','shot',presets,block.shot)}
        </div>
        ${block.director?`<details><summary>Director coverage · ${escapeHTML(directorMoves[block.director.move])} · ${block.director.focal} mm</summary>
          <p>${escapeHTML([block.director.mood,block.director.continuity,block.director.cues].filter(Boolean).join(' '))}</p></details>`:''}
        <label><input type="checkbox" data-board-field="render-select" ${selectedBlocks.has(block.id)?'checked':''}> Select block for render</label>
        ${picker('Video backend','videoBackend',[['','Project / series default'],...videoBackends],block.videoBackend??'')}
        <label>Dialogue<textarea data-board-field="text" maxlength="450">${escapeHTML(block.text)}</textarea></label>
        <label>Scene action<textarea aria-label="Scene action" data-board-field="action" maxlength="1200">${escapeHTML(block.action??'')}</textarea></label>
        ${profile?`<fieldset class="bible-tags"><legend>Cast in ${escapeHTML(profile.name)}</legend>
          ${profile.characters.map(entry=>`<label><input type="checkbox" data-board-field="character-tag" data-character="${entry.id}"
            ${taggedBibleEntries(profile,block).includes(entry)?'checked':''}> ${escapeHTML(entry.identity.name)}</label>`).join('')||'Add entries in Series Bible.'}
          </fieldset>`:''}
        <div class="storyboard-fields">
          <label>Duration (frames)<input type="number" data-board-field="frames" min="1" max="${60*fps}" value="${block.frames}"></label>
          ${picker('Pocket TTS voice','voice-preset',pocketVoicePresets,'warm')}
        </div>
        <label><span class="storyboard-reference"></span><input type="file" data-board-field="reference" accept="audio/*"></label>
        ${button('Use built-in voice','data-board-action="clear-reference" hidden')}
        <p class="storyboard-state" role="status"></p>
        <div class="actions">
          ${button('Queue dialogue','data-board-action="queue"')}
          ${profile?button('Copy Prompt','data-board-action="copy-prompt"')+
            button('Export Reference Pack','data-board-action="export-references"')+
            button('Place Tagged Cast','data-board-action="place-cast"'):''}
          ${button('Go to dialogue','data-board-action="locate"')}
          ${button('Move earlier','data-board-action="earlier" '+(!index?'disabled':''))}
          ${button('Move later','data-board-action="later" '+(index===blocks.length-1?'disabled':''))}
          ${button('Remove block','data-board-action="remove"')}
        </div>
      </article>`).join(''):'<p>Add a scene block, then choose a cast rig, camera shot, and dialogue.</p>';
    boardWorkspace.querySelector('[data-board-action=bind]').disabled=!blocks.length;
    boardWorkspace.querySelector('[data-board-action=add]').disabled=blocks.length>=storyboardLimit;
    boardStatus();
  }

  function storyboardInspector(heading){
    const board=project.storyboard;
    const dependencies=['Pocket TTS '+(caps.customVoice?'ready':'needed'),'Rhubarb '+(caps.rhubarb?'ready':'needed')];
    return heading('Timeline binding',
      '<label>Start frame<input type="number" min="0" max="'+(Math.min(60*fps,sceneFrames(project))-1)+
        '" value="'+(board?.start??0)+'" data-board-field="start"></label>'+
      '<p>Blocks follow in order. Duration sets the time reserved for each shot and line.</p>')+
      heading('Storyboard video',
        '<label>Batch render quality<select data-board-field="render-quality">'+
        [['','Use series / project default ('+chunkQualities.find(([key])=>key===effectiveVideoQuality(project))[1]+')'],...chunkQualities]
          .map(([key,label])=>option(key,label,batchQualities.get(project)??'')).join('')+'</select></label>'+
        button('Queue Entire Storyboard','data-board-action="queue-video-all"')+
        button('Queue Selected Blocks','data-board-action="queue-video-selected"')+
        button('Open Chunk Queue','data-tab="Chunks"'))+
      heading('Scene references',activeBible(project)?'<p>'+escapeHTML(activeBible(project).name)+'</p>'+
        button('Open Series Bible','data-tab="Bible"'):button('Choose a Show Profile','data-tab="Bible"'))+
      heading('Local dialogue','<p>'+dependencies.join(' · ')+'</p>'+
        '<p>Voice choices follow the cast rig across blocks. An optional 3–15 second reference overrides the preset for this session.</p>'+
        button('Local dependency setup','data-action="local-dependency-setup"'));
  }

  function applyStoryboard(board=project.storyboard,previous){
    const candidate={...project,storyboard:board};
    const tracks=bindStoryboard(candidate,fps,previous);
    const lineIds=new Set(tracks.lines.map(line=>line.id));
    if(candidate.captions)tracks.captions=candidate.captions.filter(cue=>!cue.link||lineIds.has(cue.link.id));
    readProject({...candidate,...tracks});
    stop();Object.assign(project,tracks,{storyboard:board});mark();redraw();
  }

  async function loadVoiceReference(source,actor,file){
    if(!file.type.startsWith('audio/')||file.size>9_000_000)throw new Error('Choose an audio reference under 9 MB.');
    const profile=activeBible(project)?.id;
    const audio=await toData(file);
    if(project!==source||activeBible(project)?.id!==profile||!project.actors.some(item=>item.id===actor))return;
    references.set(actor,audio);
    drawPanel();status('Voice reference loaded for this session');
  }

  function queueBlock(block){
    requireLine(block.text);
    if(!readyBlock(block))throw new Error('Choose a cast rig and enter dialogue.');
    if(!caps.customVoice||!caps.rhubarb)throw new Error('Enable Pocket TTS and Rhubarb in Local Dependency Setup.');
    const voice=voiceSource(project.actors.find(actor=>actor.id===block.actor));
    const profile=activeBible(project)?.id;
    const source=project;
    let jobs=boardJobs.get(source);
    if(!jobs){jobs=new Map();boardJobs.set(source,jobs);}
    const existing=jobs.get(block.id);
    if(existing&&existing.state!=='failed')return;
    applyStoryboard();
    const span=boardSpans(source.storyboard).find(item=>item.block===block);
    const line=boundBlock(source,span,fps),rack=automaticRack(line,voice);
    checkDialogueSlots(line,rack);
    const position=span.from,frames=block.frames,actor=block.actor,text=block.text.trim(),camera=block.shot,bpm=source.bpm;
    const job={state:'queued',message:'Queued for Pocket TTS'};
    jobs.set(block.id,job);boardStatus();

    function currentLine(){
      if(project!==source||activeBible(project)?.id!==profile||exporting||sequenceLoading||!source.storyboard||
        (rack?.grid?.enabled&&source.bpm!==bpm))return null;
      const current=boardSpans(source.storyboard).find(item=>item.block.id===block.id);
      const b=current?.block;
      return current?.from===position&&b.frames===frames&&b.actor===actor&&b.text.trim()===text&&b.shot===camera
        ?boundBlock(source,current,fps):null;
    }
    dialogueQueue=dialogueQueue.then(async()=>{
      try{
        if(!currentLine())throw new Error('Block changed. Apply it and queue the line again.');
        job.state='running';job.message='Generating with Pocket TTS…';
        if(project===source)boardStatus();
        const response=await api('voice',JSON.stringify({text,...voice}));
        const blob=await response.blob();
        if(!currentLine())throw new Error('Block changed. Apply it and queue the line again.');
        job.message=rack?'Rendering voice effects and aligning mouth shapes…':'Aligning mouth shapes with Rhubarb…';
        if(project===source)boardStatus();
        const takes=await prepareDialogueTakes(blob,'Storyboard take '+(line.takes.length+1),text,
          {rack,source:'storyboard',strict:true,blockLimit:frames/fps,bpm,start:position/fps});
        const target=currentLine();
        if(!target)throw new Error('Timeline changed. Apply the block and queue the line again.');
        checkDialogueSlots(target,rack);
        appendDialogueTakes(target,takes);
        stop();mark();
        timeline();seek(displayFrame());
        if(tab==='Voice'&&selectedLine()===target)drawPanel();
        jobs.delete(block.id);status('Storyboard dialogue ready');
      }catch(error){
        job.state='failed';job.message=error.message;
      }finally{
        if(project===source)boardStatus();
      }
    });
  }

  async function storyboardAction(key,blockId){
    if(exporting||sequenceLoading)return;
    const board=project.storyboard;
    const block=board?.blocks.find(block=>block.id===blockId);
    if(key.startsWith('director-')){await boardDirectorAction(key);return;}
    if(key==='queue-video-all'||key==='queue-video-selected'){
      await queueStoryboardVideo(key==='queue-video-all'?null:selectedBlocks);return;
    }
    if(key==='add'){
      const next=project.storyboard??={start:Math.min(frame,sceneFrames(project)-1),blocks:[]};
      if(next.blocks.length>=storyboardLimit)return;
      next.blocks.push({id:id(),actor:selectedActor()?.id??'',text:'',shot:'master',frames:4*fps});
      mark();drawStoryboard();$('panel').querySelector('[data-board-field=start]').value=next.start;
    }else if(key==='bind'){
      applyStoryboard();status('Storyboard applied to the timeline');
    }else if(block){
      if(key==='queue'){queueBlock(block);return;}
      if(['copy-prompt','export-references','place-cast'].includes(key)){
        const result=compileBibleScene(project,block,boardCamera(block),block.frames/fps);
        if(key==='place-cast'){await placeBibleCast(result.characters);return;}
        if(key==='export-references'){
          const assets={...project.seriesBibles.assets};
          const characters=await Promise.all(result.characters.map(async entry=>{
            if(entry.views.sheet||!Object.keys(entry.views).length)return entry;
            const path=assetPath(entry,'sheet');
            assets[path]={data:await assembleBibleSheet(entry,assets)};
            return {...entry,views:{...entry.views,sheet:path}};
          }));
          await download(compileReferencePack({...result,characters},assets),cleanName(result.profile.name)+'-References.zip');
        }else await copyBiblePrompt(result.prompt);
        return;
      }
      if(key==='clear-reference'){references.delete(block.actor);drawPanel();return;}
      if(key==='locate'){
        const line=boundBlock(project,boardSpans(board).find(item=>item.block===block),fps);
        if(line){lineId=line.id;shotId=boardShotId(block.id);switchTab('Voice');jump(line.start);redraw();}
        return;
      }
      const blocks=board.blocks.slice(),index=blocks.indexOf(block);
      if(key==='remove'){
        const linked=project.lines.some(line=>line.id===boardLineId(block.id));
        if(linked&&!confirm('Remove this storyboard block and its linked timeline clips?'))return;
        blocks.splice(index,1);
        if(linked){applyStoryboard({...board,blocks},board.blocks);return;}
      }else{
        const other=index+(key==='earlier'?-1:1);
        if(other<0||other>=blocks.length)return;
        [blocks[index],blocks[other]]=[blocks[other],blocks[index]];
      }
      project.storyboard={...board,blocks};
      mark();drawStoryboard();
    }
  }

  function storyboardInput(input){
    const key=input.dataset.boardField;
    if(!key||key==='reference'||exporting||sequenceLoading)return;
    const id=input.closest('[data-board-block]')?.dataset.boardBlock;
    const block=project.storyboard?.blocks.find(block=>block.id===id);
    if(key==='render-quality'){
      batchQualities.set(project,input.value);
      return;
    }
    if(key==='start'){
      const start=input.valueAsNumber;
      if(!Number.isInteger(start)||!input.validity.valid)return;
      (project.storyboard??={start,blocks:[]}).start=start;
    }else if(block){
      if(key==='render-select'){
        if(input.checked)selectedBlocks.add(block.id);else selectedBlocks.delete(block.id);
        return;
      }
      if(key==='videoBackend'){
        if(input.value)block.videoBackend=input.value;else delete block.videoBackend;
        mark();return;
      }
      if(key==='frames'&&(!Number.isInteger(input.valueAsNumber)||!input.validity.valid))return;
      if(key==='voice-preset'){
        const actor=project.actors.find(actor=>actor.id===block.actor);
        if(!actor)return;
        setPocketPreset(actor,input.value);
      }else if(key==='character-tag'){
        const profile=activeBible(project);
        if(!profile?.characters.some(entry=>entry.id===input.dataset.character))return;
        const tags=new Set(taggedBibleEntries(profile,block).map(entry=>entry.id));
        if(input.checked)tags.add(input.dataset.character);else tags.delete(input.dataset.character);
        block.castTags={...block.castTags,[profile.id]:[...tags]};
      }else{
        if(block.director&&key==='shot'){
          block.director={...block.director,focal:storyboardShots[input.value].focal,
            subject:['master','wide'].includes(input.value)?'both':block.actor||'both',frameX:0};
          delete block.director.shoulder;
        }
        block[key]=key==='frames'?input.valueAsNumber:input.value;
      }
    }else return;
    mark();boardStatus();
  }

  const bibleWorkspace=$('series-bible-workspace');
  const pendingBibleAssets=new WeakMap();
  const bibleCharacter=()=>activeBible(project)?.characters.find(entry=>entry.id===bibleEntry);
  const bibleLibrary=()=>project.seriesBibles??={active:null,profiles:[],assets:{}};

  function chooseBible(id){
    bibleLibrary().active=id||null;
    bibleEntry=null;
    references.clear();
    stop();mark();redraw();
  }

  function drawSeriesBible(){
    const active=tab==='Bible';
    bibleWorkspace.hidden=!active;
    document.querySelector('.workspace').classList.toggle('bible-mode',active);
    if(!active)return;
    metalPreview?.hide();
    const profile=activeBible(project),entry=bibleCharacter(),library=project.seriesBibles;
    const locked=Boolean(profile?.locked),characterLocked=Boolean(entry?.locked);
    const picker=(label,key,choices,value,disabled=false)=>
      `<label>${label}<select aria-label="${label}" data-bible="${key}" ${disabled?'disabled':''}>${choices.map(([id,name])=>option(id,name,value)).join('')}</select></label>`;
    const words=(label,key,value,max,disabled=false)=>
      `<label>${label}<textarea aria-label="${label}" data-bible="${key}" maxlength="${max}" rows="2" ${disabled?'disabled':''}>${escapeHTML(value)}</textarea></label>`;
    const input=(label,key,value,max,disabled=false)=>
      `<label>${label}<input aria-label="${label}" data-bible="${key}" maxlength="${max}" value="${escapeHTML(value)}" ${disabled?'disabled':''}></label>`;
    const task=(label,action,attrs='')=>button(label,`type="button" data-action="bible-${action}" ${attrs}`);
    const choices=Object.entries(biblePresets).map(([key,value])=>[key,value.name]);
    const images=entry?bibleViews.map(([slot,label])=>{
      const data=library.assets[entry.views[slot]]?.data;
      return `<div class="bible-reference"><label>${label}<input data-bible="view-${slot}" type="file" accept="image/png,image/jpeg,image/webp" ${characterLocked?'disabled':''}></label>
        ${data?`<img loading="lazy" src="${escapeHTML(data)}" alt="${label}">`:'<span class="bible-empty">No reference</span>'}
        ${data&&!characterLocked?task('Remove '+label,'remove-view-'+slot):''}</div>`;
    }).join(''):'';
    const actorChoices=[['','Unlinked'],...project.actors.filter(actor=>actor.id===entry?.actor||
      !profile?.characters.some(other=>other.actor===actor.id)).map(actor=>[actor.id,actor.name])];
    bibleWorkspace.innerHTML=`<header class="plan-toolbar"><h2>Series &amp; Character Bible</h2>
      <div class="actions">${task('Import Show Profile','import')}${profile?task('Export Show Profile','export'):''}</div></header>
      <div class="bible-content"><section class="storyboard-block" aria-label="Series Visual Bible"><h3>Series Visual Bible</h3>
        <div class="bible-fields">${picker('Series / Show Profile','active',[['','Unassigned'],
          ...(library?.profiles??[]).map(item=>[item.id,item.name])],library?.active??'')}
        ${picker('New profile preset','new-preset',choices,biblePreset)}</div>
        <div class="actions">${task('Create Show Profile','create')}</div>
        ${profile?`<div class="bible-fields">${input('Show name','profile-name',profile.name,100,locked)}
          ${picker('Style preset','style-preset',choices,profile.preset,locked)}
          ${picker('Aspect ratio','style-aspect',bibleAspects.map(value=>[value,value]),profile.style.aspect,locked)}
          ${picker('Series video backend','video-backend',[['','Project default'],...videoBackends],profile.videoBackend??'')}
          ${picker('Series render quality','video-quality',[['','Project default'],...chunkQualities],profile.videoQuality??'')}</div>
          ${styleFields.map(([key,label])=>words(label,'style-'+key,profile.style[key],900,locked)).join('')}
          <div class="actions">${task(locked?'Unlock Series Style':'Lock Series Style','lock-style')}</div>`:''}
      </section>
      ${profile?`<section class="storyboard-block" aria-label="Character Bible"><h3>Character Bible</h3>
        <div class="bible-fields">${picker('Character Bible entry','character',[['','Select an entry'],
          ...profile.characters.map(item=>[item.id,item.identity.name])],entry?.id??'')}
        ${entry?picker('Linked cast rig','link-actor',actorChoices,project.actors.some(actor=>actor.id===entry.actor)?entry.actor:''):''}</div>
        <div class="actions">${task('Add Character Bible Entry','new-character')}
        ${selectedActor()&&!profile.characters.some(item=>item.actor===selectedActor().id)?task('Add Selected Cast Member','new-linked'):''}</div>
        ${entry?`<h4>Identity &amp; Physical Lock</h4><div class="bible-fields">
          ${identityFields.map(([key,label])=>input(label,'identity-'+key,entry.identity[key],400,characterLocked)).join('')}</div>
          <h4>Personality &amp; Acting</h4>${actingFields.map(([key,label])=>words(label,'acting-'+key,entry.acting[key],400)).join('')}
          <h4>Multi-View References</h4><div class="bible-images">${images}</div>
          <div class="actions">${task(characterLocked?'Unlock Character Design':'Lock Character Design','lock-character')}
            ${task('Assemble Character Sheet','assemble',characterLocked?'disabled':'')}
            ${entry.views.close?task('Autotrace Close-Up Rig','trace'):''}</div>
          <h4>Voice Profile</h4><div class="bible-fields">${picker('Bible Pocket TTS voice','voice-preset',pocketVoicePresets,entry.voice.preset)}
          ${Object.entries(rackValues).filter(([key])=>key!=='range').map(([key,[label,min,max,step]])=>
            `<label>${label}<input data-bible="voice-${key}" type="number" min="${min}" max="${max}" step="${step}" value="${entry.voice[key]}"></label>`).join('')}</div>
          <label>Saved custom voice reference<input data-bible="voice-file" type="file" accept="audio/*"></label>
          ${entry.voice.reference?task('Remove Saved Voice Reference','remove-voice'):''}
          `:''}</section>`:''}</div>`;
  }

  function setBibleAsset(entry,slot,data,sheetLayout){
    const library=bibleLibrary(),path=assetPath(entry,slot);
    const field=slot==='voice'?entry.voice:entry.views;
    const key=slot==='voice'?'reference':slot;
    const old=library.assets[path],rigSource=entry.rigSource,previousLayout=entry.sheetLayout;
    if(slot==='sheet'){
      if(sheetLayout)entry.sheetLayout=sheetLayout;else delete entry.sheetLayout;
    }
    if(slot==='close')delete entry.rigSource;
    if(data){library.assets[path]={data};field[key]=path;}
    else{delete library.assets[path];delete field[key];}
    try{validateBibleLibrary(library);}
    catch(error){
      if(rigSource)entry.rigSource=rigSource;
      if(previousLayout)entry.sheetLayout=previousLayout;else delete entry.sheetLayout;
      if(old){library.assets[path]=old;field[key]=path;}
      else{delete library.assets[path];delete field[key];}
      throw error;
    }
    mark();drawSeriesBible();
  }

  async function bibleInput(input){
    if(exporting||sequenceLoading)return;
    const {bible:key}=input.dataset;
    if(!key)return;
    const value=input.value,profile=activeBible(project),entry=bibleCharacter();
    if(key==='active'){chooseBible(value);return;}
    if(key==='new-preset'){biblePreset=value;return;}
    if(key==='character'){bibleEntry=value;drawSeriesBible();return;}
    if(!profile)return;
    if(key==='video-backend'){
      if(value)profile.videoBackend=value;else delete profile.videoBackend;
    }else if(key==='video-quality'){
      if(value)profile.videoQuality=value;else delete profile.videoQuality;
    }else if(key==='link-actor'&&entry){
      if(profile.characters.some(other=>other!==entry&&value&&other.actor===value))return;
      entry.actor=value;
    }else if(key==='profile-name'&&!profile.locked){
      if(!value.trim()){input.value=profile.name;return;}
      profile.name=value.trim();
    }else if(key==='style-preset'&&!profile.locked){
      profile.preset=value;
      profile.style=newBible(profile.id,profile.name,value).style;
      mark();drawSeriesBible();return;
    }else if(key.startsWith('style-')&&!profile.locked)profile.style[key.slice(6)]=value;
    else if(key.startsWith('identity-')&&entry&&!entry.locked){
      if(key==='identity-name'&&!value.trim()){input.value=entry.identity.name;return;}
      entry.identity[key.slice(9)]=value;
    }else if(key.startsWith('acting-')&&entry)entry.acting[key.slice(7)]=value;
    else if(entry&&(key==='voice-file'||key.startsWith('view-'))){
      const slot=key==='voice-file'?'voice':key.slice(5),file=input.files[0],source=project;
      if(!file||(slot!=='voice'&&entry.locked))return;
      const pending=pendingBibleAssets.get(entry)??new Map(),selection={};
      pendingBibleAssets.set(entry,pending);pending.set(slot,selection);
      let data;
      if(slot==='voice'){
        if(!file.type.startsWith('audio/')||file.size>9_000_000)throw new Error('Choose an audio reference under 9 MB.');
        data=await toData(file);
        const buffer=await decode(data);
        if(buffer.duration<3||buffer.duration>15)throw new Error('Choose a 3–15 second voice reference.');
      }else data=await portraitFile(file);
      if(source!==project||profile!==activeBible(project)||!profile.characters.includes(entry)
        ||pending.get(slot)!==selection||(slot!=='voice'&&entry.locked))return;
      pending.delete(slot);
      setBibleAsset(entry,slot,data);return;
    }else if(entry&&key.startsWith('voice-')){
      if(input.type==='number'&&(!input.validity.valid||!Number.isFinite(input.valueAsNumber))){
        input.value=entry.voice[key.slice(6)];return;
      }
      entry.voice[key.slice(6)]=input.type==='number'?input.valueAsNumber:value;
    }else return;
    mark();
  }

  async function assembleBibleSheet(entry,assets){
    const slots=bibleViews.filter(([slot])=>slot!=='sheet');
    if(!slots.some(([slot])=>entry.views[slot]))throw new Error('Add a front, side, or close-up image to assemble a sheet.');
    const canvas=document.createElement('canvas');
    canvas.width=1440;canvas.height=860;
    const c=canvas.getContext('2d');
    c.fillStyle='#141b26';c.fillRect(0,0,canvas.width,canvas.height);
    c.fillStyle='#f2f5fb';c.font='bold 32px system-ui';c.fillText(entry.identity.name,24,56,1392);
    for(const [i,[slot,label]] of slots.entries()){
      const x=i*480+16,y=96,w=448,h=692;
      c.fillStyle='#222d40';c.fillRect(x,y,w,h);
      if(entry.views[slot]){
        const art=await loadPortrait(assets[entry.views[slot]].data);
        const scale=Math.min(w/art.width,h/art.height);
        const width=art.width*scale,height=art.height*scale;
        c.drawImage(art,x+(w-width)/2,y+(h-height)/2,width,height);
      }
      c.fillStyle='#f2f5fb';c.font='22px system-ui';c.fillText(label,x,823,w);
    }
    return canvas.toDataURL('image/png');
  }

  async function placeBibleCast(entries,{trace=false}={}){
    const source=project,profile=activeBible(project),revision=projectRevision;
    const actors=project.actors.slice(),bindings=[];
    const pending=entries.filter(entry=>trace||!actors.some(actor=>actor.id===entry.actor));
    if(!entries.length)throw new Error('Tag at least one Character Bible entry.');
    for(const entry of pending){
      const art=source.seriesBibles.assets[entry.views.close]?.data;
      if(!art)throw new Error('Add a Close-Up Portrait for '+entry.identity.name+' first.');
      const actor=actors.find(actor=>actor.id===entry.actor);
      const traced=trace?await importPortrait(art,source,revision):{art};
      if(!traced||project!==source||projectRevision!==revision||exporting)return;
      if(actor){
        const updated={...actor,...traced,portraitTrace:traced.portraitTrace,lipMarks:undefined};
        actors[actors.indexOf(actor)]=updated;
        bindings.push([entry,updated]);
      }else{
        const placed={...createCharacter(id(),entry.identity.name,art),...traced,x:openCastMark(actors)};
        actors.push(placed);bindings.push([entry,placed]);
      }
    }
    if(!pending.length){status('Tagged cast is already on Stage');return;}
    readProject({...source,actors});
    await loadWorkspaceArt({...source,actors});
    if(project!==source||projectRevision!==revision||exporting){await loadWorkspaceArt();return;}
    source.actors=actors;
    for(const [entry,actor] of bindings){entry.actor=actor.id;if(trace)entry.rigSource=entry.views.close;}
    actorId=bindings[0][1].id;
    if(trace){tab='Rig';rig=true;}
    stop();mark();redraw();
    status(trace?'Close-up linked to the cast rig':'Tagged cast placed on Stage');
  }

  async function bibleAction(key){
    const profile=activeBible(project),entry=bibleCharacter(),source=project;
    if(key==='import'){$('show-profile-file').click();return;}
    if(key==='create'){
      const library=bibleLibrary();
      if(library.profiles.length>=bibleLimit)throw new Error('A project supports up to eight show profiles.');
      const next=newBible(id(),biblePreset==='custom'?project.show.slice(0,94)+' style':'',biblePreset);
      if(biblePreset==='custom')next.locked=false;
      library.profiles.push(next);chooseBible(next.id);return;
    }
    if(!profile)return;
    if(key==='export'){
      const file=portableBible(project.seriesBibles,profile);
      await download(new Blob([JSON.stringify(file)],{type:'application/json'}),cleanName(profile.name)+'.ltkshow');
      return;
    }
    if(key==='lock-style')profile.locked=!profile.locked;
    else if(key==='new-character'||key==='new-linked'){
      if(profile.characters.length>=characterLimit)throw new Error('A show profile supports up to 24 Character Bible entries.');
      const actor=key==='new-linked'?selectedActor():null;
      if(actor&&profile.characters.some(entry=>entry.actor===actor.id))return;
      const next=newBibleCharacter(id(),actor);
      profile.characters.push(next);bibleEntry=next.id;
    }else if(!entry)return;
    else if(key==='lock-character')entry.locked=!entry.locked;
    else if(key==='trace'){await placeBibleCast([entry],{trace:true});return;}
    else if(key==='remove-voice'){setBibleAsset(entry,'voice',null);return;}
    else if(!entry.locked&&key.startsWith('remove-view-')){setBibleAsset(entry,key.slice(12),null);return;}
    else if(!entry.locked&&key==='assemble'){
      const revision=projectRevision,data=await assembleBibleSheet(entry,project.seriesBibles.assets);
      if(source===project&&projectRevision===revision)setBibleAsset(entry,'sheet',data,'studio-three-panel');
      return;
    }else return;
    mark();drawSeriesBible();
  }

  async function copyBiblePrompt(prompt){
    if(navigator.clipboard?.writeText){
      try{await navigator.clipboard.writeText(prompt);status('Scene prompt copied');return;}catch(_){}
    }
    const previous=boardWorkspace.querySelector('.bible-copy');
    previous?.remove();
    const fallback=document.createElement('textarea');
    fallback.className='bible-copy';fallback.setAttribute('aria-label','Compiled scene prompt');
    fallback.readOnly=true;fallback.value=prompt;
    boardWorkspace.querySelector('.plan-toolbar').after(fallback);
    fallback.select();
    if(document.execCommand('copy')){fallback.remove();status('Scene prompt copied');}
    else status('Prompt selected. Use Copy to put it on the clipboard.');
  }

  const productionOverviewActive=()=>tab==='Plan'&&isStoryProduction(project)&&!screenplayTools;
  const roleTitle=s=>s.toLowerCase().replace(/(^|\s)\S/g,c=>c.toUpperCase());
  const productionTime=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
  const shotLabel=view=>({ESTABLISH:'Establishing wide',WIDE:'Wide shot',A:'Close-up A',B:'Close-up B',
    MED_A:'Medium shot A',MED_B:'Medium shot B',FULL_A:'Full shot A',FULL_B:'Full shot B',
    INSERT:'Detail insert',TOP:'High angle',REVERSE:'Reverse angle',PUSH_A:'Push in A',PUSH_B:'Push in B'})[view]??view;
  function drawProductionOverview(state) {
    const {scenes,selected}=state;
    const seconds=scenes.reduce((sum,s)=>sum+(s.seconds??0),0);
    const allShots=scenes.reduce((sum,s)=>sum+s.cuts.length,0);
    const allLines=scenes.reduce((sum,s)=>sum+s.lines.length,0);
    const sceneButtons=scenes.map((s,i)=>'<button type="button" data-plan="workbench-scene-'+i+'" aria-pressed="'+(i===outlineIndex)+'">'+
      '<span class="scene-number">'+String(i+1).padStart(2,'0')+'</span><span class="scene-label">'+escapeHTML(s.name)+(s.current?' <small>· Open</small>':'')+
      '</span><small>'+(s.seconds===null?'—':productionTime(s.seconds))+'</small></button>').join('');
    const title=project.productionPack.title;
    const details=selected?'<div><p class="location">'+escapeHTML(selected.scene.heading)+'</p><h2>'+escapeHTML(selected.name)+'</h2>'+
      (selected.segment?.brief?'<p class="brief">'+escapeHTML(selected.segment.brief)+'</p>':'')+'</div>'+
      '<section><h3>What happens</h3><ol class="production-action-list">'+selected.scene.actions.map(a=>'<li>'+escapeHTML(a)+'</li>').join('')+'</ol></section>'+
      '<section><h3>Planned camera cuts</h3><div class="production-cuts">'+(selected.cuts.length?selected.cuts.map(c=>{
        const planned=selected.segment?.setup?.coverage?.find(s=>s.start_seconds===c.time);
        return '<div class="production-cut"><small>'+(Number.isFinite(c.time)?productionTime(c.time):'Check screenplay')+'</small><strong>'+escapeHTML(shotLabel(c.view))+'</strong>'+
          (planned?'<small>'+planned.lens+' mm</small>':'')+'</div>';
      }).join(''):'<p>No camera cues authored yet.</p>')+'</div></section>'+
      '<section><h3>Dialogue</h3>'+ (selected.lines.length?selected.lines.map(l=>'<div class="production-line"><b>'+escapeHTML(l.speaker)+'</b><p>'+escapeHTML(l.text)+'</p></div>').join(''):'<p>No dialogue in this scene.</p>')+'</section>':
      '<p>No scenes yet. Open Screenplay &amp; advanced to write a scene.</p>';
    $('production-workbench').innerHTML='<header class="production-header"><div><h2>'+escapeHTML(title)+'</h2><p>Production plan · '+escapeHTML(project.show)+'</p></div>'+
      button('Screenplay & advanced','data-plan="advanced"')+'</header>'+
      '<div class="production-stats"><span><strong>'+scenes.length+'</strong> scenes</span><span><strong>'+allShots+'</strong> planned shots</span><span><strong>'+allLines+'</strong> lines</span>'+
      (seconds?'<span><strong>'+productionTime(seconds)+'</strong> planned runtime</span>':'')+'</div>'+
      '<div class="production-layout"><nav class="production-scenes" aria-label="Film scenes"><h3>Scenes</h3>'+sceneButtons+'</nav><article class="production-detail" aria-label="Selected scene">'+details+'</article></div>';
  }

  function drawProductionNext(state) {
    const {selected,missing,current,hasTimeline,matchingTimeline,hasPicture,recorded}=state;
    if(!selected){$('panel').innerHTML='<h3>Start your screenplay</h3>'+button('Open screenplay','data-plan="advanced"');return;}
    const index=selected.roles.indexOf(missing[0]);
    const currentOther=state.scenes.some(s=>s.current)&&!current;
    const separate=(hasTimeline&&!matchingTimeline)||currentOther;
    const primary=missing.length?'<h3>Create '+escapeHTML(roleTitle(missing[0].speaker))+'</h3><p>This scene needs '+missing.length+' more speaking '+(missing.length===1?'role':'roles')+'. Start with the cast; the script is already here.</p>'+
      button('Create '+roleTitle(missing[0].speaker),'class="accent" data-plan="cast-create-'+index+'"')+
      button('Import character artwork','data-plan="cast-import-'+index+'"'):
      !matchingTimeline?'<h3>'+(separate?'Save a separate scene draft':'Prepare the scene timeline')+'</h3><p>'+(separate?
        'Keep your current scene intact. Save a new editable scene project using this cast and screenplay.':
        'Apply the authored camera cuts and dialogue to the current scene. Dialogue timing is provisional; no voices are generated yet.')+'</p>'+
      button(separate?'Save new scene draft':'Prepare '+(selected.seconds?selected.seconds+'-second ':'')+'scene','class="accent" data-plan="'+(separate?'workbench-save-scene':'workbench-stage')+'"'):
      !hasPicture?'<h3>Build the environment</h3><p>The scene timeline is in place. Build the pictured setting before previewing it.</p>'+
        button('Open set builder','class="accent" data-tab="Set"'):
      recorded<project.lines.length?'<h3>Record the dialogue</h3><p>'+recorded+' of '+project.lines.length+' timeline lines have selected audio takes.</p>'+button('Open dialogue editor','class="accent" data-tab="Voice"'):
      '<h3>Review the scene</h3><p>Check the character performances, camera framing and audio. Nothing is approved for release yet.</p>'+
        button('Open stage & timeline','class="accent" data-tab="Camera"');
    const optionsFor=r=>[['','Choose existing actor'],...project.actors.map(a=>[a.id,a.name])].map(([v,l])=>option(v,l,r.actor?.id??'')).join('');
    const roles=selected.roles.map((r,i)=>'<article class="production-role"><header><strong>'+(r.actor?.art?'<img class="avatar" alt="" src="'+escapeHTML(r.actor.art)+'">':'')+escapeHTML(roleTitle(r.speaker))+'</strong><small>'+
      (r.actor?'Cast assigned':'Not cast')+'</small></header>'+
      (r.character?.age?'<p>'+escapeHTML(String(r.character.age))+'</p>':'')+
      (r.character?.acting?'<p>'+escapeHTML(String(r.character.acting))+'</p>':'')+
      '<label>Actor<select data-speaker="'+escapeHTML(r.speaker)+'" aria-label="Cast '+escapeHTML(roleTitle(r.speaker))+'">'+optionsFor(r)+'</select></label>'+
      (r.actor?button('Edit '+r.actor.name+' rig','data-actor="'+escapeHTML(r.actor.id)+'"')+
        (r.actor?button(r.actor.chibiRig?.meta?.illustratedBaseline?'Create illustrated variant':r.actor.chibiRig?.meta?.glamRecipe?.components?'Edit prior procedural recipe':r.actor.chibiRig?.meta?.artistry?'Edit original artwork':'Edit character composition','data-plan="cast-design-'+i+'"'):''):
        button('Create '+roleTitle(r.speaker),'data-plan="cast-create-'+i+'"')+
        button('Import artwork or rig','data-plan="cast-import-'+i+'"'))+'</article>').join('');
    $('panel').innerHTML='<div class="production-step"><p>Next step · Scene '+(outlineIndex+1)+'</p>'+primary+'</div>'+
      button('Nevaeh · Produce episode','data-plan="produce-episode"')+
      '<h3>Cast for this scene</h3><div class="production-cast">'+(roles||'<p>No speaking roles for this scene.</p>')+'</div>'+
      (matchingTimeline?'<h3>Scene tools</h3><div class="production-tool-list">'+(isGrannyOpening(project,outlineIndex)?button('Stage Granny’s first-scene performance','class="accent" data-plan="granny-performance"'):'')+
        button('Environment & props','data-tab="Set"')+button('Performance & rigging','data-tab="Rig"')+
        button('Camera cuts & framing','data-tab="Camera"')+button('Lighting','data-tab="Light"')+button('Graphics & effects','data-action="scene-effects-workshop"')+
        button('Dialogue & takes','data-tab="Voice"')+button('Music & sound','data-tab="Music"')+'</div>':
        '<p>After casting, Studio can lay out the editable camera and dialogue tracks.</p>')+
      '<p>Cast assignments and the current scene save with your Studio project. Planned shots and draft assets are not finished footage.</p>';
  }

  function drawPlanWorkspace() {
    const active=tab==='Plan';
    $('plan-workspace').hidden=!active;
    document.querySelector('.workspace').classList.toggle('planning-mode',active);
    const overview=productionOverviewActive();
    document.querySelector('.workspace').classList.toggle('production-workbench-mode',overview);
    $('story-production-home').hidden=!isStoryProduction(project)||active||resetActive;
    $('production-toggle').hidden=overview;
    $('production-toggle').textContent=isStoryProduction(project)?'Scene bin':'Production';
    $('production-workbench').hidden=!overview;
    $('screenplay-editor').hidden=overview;
    $('back-to-production').hidden=!isStoryProduction(project);
    if(overview){
      const state=workbenchState(project,outlineIndex);
      outlineIndex=clamp(outlineIndex,0,Math.max(0,state.scenes.length-1));
      drawProductionOverview(state);
    }
    if(active) {
      metalPreview?.hide();
      const planning=project.planning ?? emptyPlanning();
      $('plan-script').value=planning.script;
      $('plan-notes').value=planning.notes;
    }
  }

  function drawPlanInspector() {
    if(productionOverviewActive()){drawProductionNext(workbenchState(project,outlineIndex));return;}
    const {scenes}=parseScreenplay(project.planning?.script ?? '');
    outlineIndex=clamp(outlineIndex,0,Math.max(0,scenes.length-1));
    const scene=scenes[outlineIndex];
    const speakers=[...new Set((scene?.dialogue ?? []).map(line=>line.speaker))];
    const sceneOptions=scenes.map((entry,i)=>[i,(i+1)+'. '+entry.heading]);
    const casting=speakers.map((speaker,i)=>
      '<label>'+escapeHTML(speaker)+`<select data-speaker="${escapeHTML(speaker)}" aria-label="Cast role ${i+1}: ${escapeHTML(speaker)}">`+
      [['','Choose actor'],...project.actors.map(actor=>[actor.id,actor.name])]
        .map(([value,label])=>option(value,label,assignedActor(project,speaker)?.id ?? '')).join('')+'</select></label>'
    ).join('');
    $('panel').innerHTML='<h3>Scene outline</h3>'+
      (scene
        ? select('Screenplay scene','plan-scene',sceneOptions,outlineIndex)+
          '<p>'+scene.dialogue.length+' dialogue clips · '+scene.shots.length+' camera notes</p>'
        : '<p>Add an INT. or EXT. scene heading to create an outline entry.</p>')+
      '<div class="actions">'+button('Open script at scene','data-plan="focus" '+(!scene?'disabled':''))+
      button('Refresh outline','data-plan="refresh"')+
      button('Nevaeh · Produce episode','data-plan="produce-episode"')+'</div>'+
      (speakers.length?'<h3>Scene casting</h3>'+casting:'')+
      '<div class="actions">'+button('Block selected scene','data-plan="block" '+(!scene?'disabled':''))+
      button('Infer blocking from action','data-plan="infer" '+(!scene?.actions.length?'disabled':''))+'</div>'+
      (scene?'<p>Save the selected scene as a separate Studio project.</p>':'')+productionPanel();
  }

  function documentaryPanel(pack){
    const doc=pack?.documentary?.version===1&&Array.isArray(pack.documentary.sources)&&Number.isInteger(pack.documentary.totalFrames)?pack.documentary:null;
    const stages=doc?documentaryWorkflow(pack):[];
    return '<h3>Documentary production</h3>'+
      '<label>Topic<input id="doc-topic" maxlength="100" value="'+escapeHTML(doc?pack.title:'')+'"></label>'+
      '<label>Series<select id="doc-series"><option value="WHAT_IF" '+(doc?.series==='WHAT_IF'?'selected':'')+'>WHAT IF?</option><option value="ORIGINALS" '+(doc?.series==='ORIGINALS'?'selected':'')+'>Lightek Originals</option></select></label>'+
      '<label>Length (seconds)<input id="doc-duration" type="number" min="12" max="600" step="0.25" value="'+(doc?doc.totalFrames/24:60)+'"></label>'+
      '<label>Point of divergence (WHAT IF?)<textarea id="doc-premise" maxlength="320">'+escapeHTML(doc?.premise??'')+'</textarea></label>'+
      '<label>Local research dossier (JSON)<textarea id="doc-dossier" spellcheck="false">'+escapeHTML(JSON.stringify({claims:doc?.sources??[]},null,2))+'</textarea></label>'+
      '<div class="actions">'+button('Build documentary plan','data-plan="documentary-build"')+
      (doc?button('Assemble editable episode','data-plan="documentary-open"'):'')+'</div>'+
      (doc?'<p>'+escapeHTML(String(doc.sources.length))+' local sources · '+pack.segments.length+' timed shots. Illustrative draft.</p>'+
      '<h3>Production command center</h3>'+stages.map((stage,i)=>'<p><strong>'+escapeHTML(stage.name)+'</strong> · <span '+(i===1?'id="doc-review-state"':'')+'>'+escapeHTML(stage.state)+'</span> — '+escapeHTML(stage.next)+'</p>').join('')+
      '<label>Reviewer<input id="doc-reviewer" maxlength="100"></label><label>Plan review notes<textarea id="doc-review-notes" maxlength="2000"></textarea></label>'+
      '<div class="actions">'+button('Record local plan review','data-plan="documentary-review"')+
      button('Check saved review','data-plan="documentary-review-check"')+
      button('Save plan and review','data-plan="pack-save"')+'</div>'+
      '<p>Plan review is not dailies QA, master approval or publication authorization.</p>':'');
  }

  async function documentaryAction(command){
    const pack=project.productionPack;
    if(command==='documentary-build'){
      const raw=$('doc-dossier').value;
      if(raw.length>350000)throw new Error('Local dossier exceeds the size limit.');
      const next=documentaryPack({topic:$('doc-topic').value,series:$('doc-series').value,
        duration:Number($('doc-duration').value),premise:$('doc-premise').value},JSON.parse(raw));
      const reels=buildDocumentaryReels(next,id);
      if(pack&&!confirm('Replace the current production pack? Save any previous plan first.'))return;
      project.productionPack=next;productionReels=reels;builtEpisodeTitle=next.title;packSegment=0;reelChoice=0;mark();
      drawPlanInspector();status('Documentary plan and '+reels.length+' editable reels ready');
    }else{
      if(!pack?.documentary)throw new Error('Build a documentary plan first.');
      if(command==='documentary-open'){
        if(sequenceDirty&&!confirm('Replace the unsaved sequence with this episode?'))return;
        const reels=buildDocumentaryReels(pack,id);
        const edit=assembleEpisode(reels,pack.title);sequenceBlob(edit);
        productionReels=reels;builtEpisodeTitle=pack.title;reelChoice=0;
        await openSequence(edit);return;
      }
      if(command==='documentary-review'){
        buildDocumentaryReels(pack,id);
        if(!confirm('Record a local review of this exact plan? This does not authorize a master or distribution.'))return;
        pack.planReview=await recordPlanReview(pack,$('doc-reviewer').value,$('doc-review-notes').value);
        mark();$('doc-review-state').textContent='locally reviewed';status('Plan review recorded. Save the project or production pack.');
      }else if(command==='documentary-review-check'){
        const current=await planReviewCurrent(pack);
        $('doc-review-state').textContent=current?'locally reviewed':'draft';
        status(current?'The saved local plan review matches this revision.':'No current plan review; review the exact revision.');
      }
    }
  }

  function productionPanel(){
    const bible=project.showBible,pack=project.productionPack,segment=pack?.segments[packSegment];
    const plain=(label,key,value,max)=>textField(label,key,typeof value==='string'?value:'',max);
    return documentaryPanel(pack)+'<h3>Show bible</h3><div class="actions">'+button('New show bible','data-plan="bible-new"')+
      button('Import show bible','data-plan="bible-import"')+
      (bible?button('Save show bible','data-plan="bible-save"'):'')+'</div>'+
      (catalog?.bibles.length?select('Bible template','production-bible',
        catalog.bibles.map((item,i)=>[i,item.title]),bibleChoice)+button('Use bible template','data-plan="bible-template"'):'')+
      (bible?textField('Bible title','production-bibleTitle',bible.title,100)+
        plain('Logline','production-logline',bible.body.logline,300)+
        plain('World','production-world',bible.body.world,400)+
        '<label>Bible sections (JSON)<textarea data-field="production-bibleBody" spellcheck="false">'+
        escapeHTML(JSON.stringify(bible.body,null,2))+'</textarea></label>'+
        (Array.isArray(bible.episodes)&&bible.episodes.length?select('Bible episode','production-bibleEpisode',
          bible.episodes.map((episode,i)=>[i,episode.title??'Episode '+(i+1)]),bibleEpisode):'')+
        (bible.shot_plan?.length||bible.episodes?.length||catalog?.packs.some(pack=>pack.key===bible.key)?button('Build timed bible episode','data-plan="pack-from-bible"'):''):'')+
      '<h3>Production packs</h3><div class="actions">'+button('Import production pack','data-plan="pack-import"')+
        button('Load built-in catalog','data-plan="catalog"')+
        (pack?button('Save production pack','data-plan="pack-save"'):'')+'</div>'+
      (catalog?.packs.length?select('Production template','production-pack',
        catalog.packs.map((item,i)=>[i,item.title]),packChoice)+button('Use production template','data-plan="pack-template"'):'')+
      (pack?'<p>'+escapeHTML(pack.title)+' · '+pack.segments.length+' segments</p>'+
        '<p>'+escapeHTML(String(pack.production?.summary??'').slice(0,450))+'</p>'+
        button('Build editable production reels','data-plan="pack-build"')+
        select('Pack segment','production-segment',pack.segments.map((item,i)=>[i,item.name]),packSegment)+
        (segment?textField('Segment name','production-segmentName',segment.name,150)+
          textField('Scene brief','production-segmentBrief',String(segment.brief??''),600)+
          field('Segment duration (s)','production-segmentLength',segment.duration_seconds,1,600,1/24):''):'')+
      (productionReels.length?select('Production reel','production-reel',productionReels.map((reel,i)=>[i,reel.title]),reelChoice)+
        '<div class="actions">'+button('Open production reel','data-plan="reel-open"')+
        button('Save production reel','data-plan="reel-save"')+
        button('Assemble full episode','data-plan="series-assemble"')+'</div>':'')+
      '<h3>Series workspace</h3>'+textField('Series workspace title','production-seriesTitle',series.title,100)+
      (series.episodes.length?select('Workspace episode','production-seriesEpisode',
        series.episodes.map((episode,i)=>[i,episode.name]),seriesSelection)+
        button('Open workspace episode','data-plan="series-openEpisode"')+
        button('Remove workspace episode','data-plan="series-removeEpisode"'):'')+
      '<div class="actions">'+button('Start episode edit','data-plan="series-new"')+
      button('Store current episode edit','data-plan="series-store" '+(sequence.episode?'':'disabled'))+
      button('Import series workspace','data-plan="series-import"')+
      button('Save series workspace','data-plan="series-save"')+'</div>';
  }

  async function libraryPlan(command){
    const saveJSON=(data,name)=>download(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),name);
    if(command==='catalog'){
      status('Reading production templates…');
      if(!catalogPending)catalogPending=productionCatalog().finally(()=>{catalogPending=null;});
      catalog=await catalogPending;
      status('Production catalog loaded');
    }else if(command==='series-assemble'||command==='series-new'||command==='series-openEpisode'){
      if(sequenceDirty&&!confirm('Replace the unsaved sequence with this episode?'))return;
      const episode=command==='series-assemble'?assembleEpisode(productionReels,builtEpisodeTitle):
        command==='series-openEpisode'?series.episodes[seriesSelection]?.edit:{...blankSequence(),title:'Untitled episode',episode:true};
      if(!episode)throw new Error('Choose an episode first.');
      sequenceBlob(episode);
      await openSequence(JSON.parse(JSON.stringify(episode)));
      return;
    }else if(command==='series-store'){
      if(!sequence.episode)throw new Error('Open or assemble an episode edit first.');
      const entry={id:id(),name:sequence.title,edit:JSON.parse(JSON.stringify(sequence))};
      const index=series.episodes.findIndex(item=>item.name===entry.name);
      if(index>=0&&!confirm('Update the stored edit for '+entry.name+'?'))return;
      const episodes=series.episodes.slice();
      if(index>=0){entry.id=episodes[index].id;episodes[index]=entry;}else episodes.push(entry);
      const next=readSeries({...series,episodes});
      if(JSON.stringify(next).length>documentBytes)throw new Error('The workspace exceeds 96 MB.');
      series=next;lomSeries?.changed();seriesSelection=index>=0?index:episodes.length-1;
      status('Episode stored · save the series workspace');
    }else if(command==='series-removeEpisode'){
      const episode=series.episodes[seriesSelection];
      if(!episode||!confirm('Remove '+episode.name+' from this workspace?'))return;
      series={...series,episodes:series.episodes.filter(item=>item!==episode)};lomSeries?.changed();
      seriesSelection=Math.max(0,Math.min(seriesSelection,series.episodes.length-1));
    }else if(command==='series-save'){
      if(lomSeries){const record=await lomSeries.flush(true);status('Series saved locally · revision '+record.revision);return;}
      const blob=new Blob([JSON.stringify(readSeries(series))],{type:'application/json'});
      if(blob.size>documentBytes)throw new Error('The workspace exceeds 96 MB.');
      await download(blob,cleanName(series.title)+'.ltkseries');
    }else if(command.endsWith('-import'))$(command+'-file').click();
    else if(command==='bible-save')await saveJSON(project.showBible,cleanName(project.showBible.title)+'.ltkbible');
    else if(command==='pack-save')await saveJSON(project.productionPack,cleanName(project.productionPack.title)+'.ltkpack');
    else if(command==='reel-save'){
      const reel=productionReels[reelChoice];
      await saveJSON(reel,cleanName(reel.title)+'.ltkcut');
    }else if(command==='reel-open'){
      if(sequenceDirty&&!confirm('Open a production reel and discard unsaved sequence changes?'))return;
      await openSequence(JSON.parse(JSON.stringify(productionReels[reelChoice])));return;
    }else if(command.startsWith('bible-')){
      if(project.showBible&&!confirm('Replace the current show bible?'))return;
      project.showBible=command==='bible-new'?blankBible(project.show):readBible(JSON.parse(JSON.stringify(catalog.bibles[bibleChoice])));
      bibleEpisode=0;mark();
    }else if(command==='pack-template'){
      if(project.productionPack&&!confirm('Replace the current production pack?'))return;
      project.productionPack=readPack(JSON.parse(JSON.stringify(catalog.packs[packChoice])));
      productionReels=[];packSegment=0;mark();
    }else if(command==='pack-build'||command==='pack-from-bible'){
      const pack=command==='pack-build'?project.productionPack:
        catalog?.packs.find(pack=>pack.key===project.showBible.key)??biblePack(project.showBible,bibleEpisode);
      productionReels=pack.documentary?buildDocumentaryReels(pack,id):buildPackReels(pack,id);builtEpisodeTitle=pack.title;reelChoice=0;
      status(productionReels.length+' editable production reels ready');
    }
    if(tab==='Plan')drawPlanInspector();
  }

  function productionEdit(key,input,n){
    if(key==='production-bible')bibleChoice=n;
    else if(key==='production-bibleEpisode')bibleEpisode=n;
    else if(key==='production-pack')packChoice=n;
    else if(key==='production-reel')reelChoice=n;
    else if(key==='production-seriesEpisode')seriesSelection=n;
    else if(key==='production-seriesTitle'){
      const title=input.value.trim();
      series=readSeries({...series,title});lomSeries?.changed();
    }
    else if(key==='production-segment'){packSegment=n;drawPlanInspector();}
    else if(key.startsWith('production-segment')){
      const pack=project.productionPack,segments=pack.segments.slice(),segment={...segments[packSegment]};
      if(key==='production-segmentName')segment.name=input.value.trim();
      else if(key==='production-segmentBrief')segment.brief=input.value.trim();
      else{
        const duration=n,ratio=duration/segment.duration_seconds;
        segment.duration_seconds=duration;
        if(segment.setup?.coverage)segment.setup={...segment.setup,coverage:segment.setup.coverage.map(shot=>({...shot,
          start_seconds:shot.start_seconds*ratio,...(Number.isFinite(shot.duration_seconds)?{duration_seconds:shot.duration_seconds*ratio}:{})}))};
        for(const key of ['performance_cues','music_cues'])if(Array.isArray(segment[key]))segment[key]=segment[key].map(cue=>({
          ...cue,...Object.fromEntries(['time','start','end'].filter(t=>Number.isFinite(cue[t])).map(t=>[t,cue[t]*ratio]))
        }));
      }
      segments[packSegment]=segment;
      let elapsed=0;
      project.productionPack=readPack({...pack,
        segments:segments.map(item=>{const at=elapsed;elapsed+=item.duration_seconds;return {...item,episode_start_seconds:at};}),
        production:{...pack.production,runtime_seconds:segments.reduce((sum,item)=>sum+item.duration_seconds,0)}});
      productionReels=[];mark();drawPlanInspector();
    }
    else {
      try{
        const next={...project.showBible};
        if(key==='production-bibleTitle')next.title=input.value.trim();
        else if(key==='production-bibleBody')next.body=JSON.parse(input.value);
        else next.body={...next.body,[key.slice(11)]:input.value.trim()};
        project.showBible=readBible(next);mark();drawPlanInspector();
      }catch(error){throw new Error('Show bible needs a title and valid JSON sections. '+error.message);}
    }
  }

  function queuePanel(heading){
    const total=renderSource==='sequence'?sequenceFrames(sequence.clips):renderSource==='scene'?timelineEnd(project):sceneFrames(project);
    const begin=renderSource==='scene'?timelineBounds(project).start:0;
    const finish=Math.max(begin+1,Math.min(total,reviewEnd??total));
    return heading('Local render queue',
      select('Render source','queue-source',[['scene','Current scene'],['sequence','Current sequence'],
        ...(using3D()?[['dailies','Six-angle video dailies'],['iso','Individual camera recording']]:[])],renderSource)+
      (renderSource==='iso'?select('Recording angle','queue-angle',dailyAngles.map((angle,i)=>[i,angle[0]]),reviewAngle):'')+
      '<div class="group">'+field('First frame','queue-from',Math.min(Math.max(begin,reviewStart),finish-1),begin,finish-1,1)+
      field('End frame (exclusive)','queue-to',finish,begin+1,Math.max(1,total),1)+'</div>'+
      select('Output format','queue-output',[['mp4','MP4 delivery'],['exr','EXR with Cryptomatte']],renderOutput)+
      select('Render frame rate','queue-rate',deliveryRates.map(rate=>[rate,Number(rateNumber(rate).toFixed(3))+' fps']),renderRate)+
      (renderOutput==='mp4'?'<label class="inline"><input type="checkbox" data-field="queue-slate" '+(includeSlate?'checked':'')+'> Opening slate</label>'+
        (includeSlate?textField('Slate label','queue-slateLabel',slateText,100)+
          field('Slate duration (s)','queue-slateSeconds',slateSeconds,.5,5,.25):''):
        '<label class="inline"><input type="checkbox" data-field="queue-hdr" '+(includeHDR?'checked':'')+'> Scene-linear HDR lighting passes</label>')+
      select('Render size','queue-height',[[540,'540p'],[720,'720p'],[1080,'1080p']],exportHeight)+
      '<div class="actions">'+button('Queue render','data-action="queue-add" '+(!total||queueRunning?'disabled':''))+
      button(queueRunning?'Rendering queue…':'Run render queue','data-action="queue-run" '+(queueRunning||!queue.some(j=>j.state!=='done')?'disabled':''))+'</div>'+
      (queue.length?'<ol>'+queue.map(j=>'<li><strong>'+escapeHTML(j.title)+'</strong><br><small>'+
        escapeHTML(renderRange(j)+' · '+j.height+'p · '+(j.output==='exr'?'EXR · ':'')+(j.message??j.state))+'</small> '+
        button('Remove job','data-action="queue-remove-'+escapeHTML(j.id)+'" '+(queueRunning?'disabled':''))+'</li>').join('')+'</ol>':
        '<p>Queued jobs hold a snapshot of the source and its frame range.</p>'))+
      heading('Editorial interchange','<p>Link cuts to the scene media references in the current sequence.</p><div class="actions">'+
        button('Import editorial cut','data-action="queue-edit-import" '+(!sequence.clips.length?'disabled':''))+
        [['otio','OpenTimelineIO'],['edl','CMX 3600 EDL'],['xml','Final Cut Pro 7 XML']].map(([key,title])=>
          button('Export '+title,'data-action="queue-edit-'+key+'" '+(!sequence.clips.length?'disabled':''))).join('')+'</div>');
  }

  function updateQueueState(job){
    return api('render-queue/state/'+job.id,JSON.stringify({state:job.state,message:job.message}));
  }
  async function queueAction(key){
    if(key==='queue-edit-import'){$('editorial-file').click();return;}
    if(key.startsWith('queue-edit-')){
      const kind=key.slice(11),data=editorialFile(readSequence(sequence),kind);
      await download(new Blob([data],{type:'text/plain;charset=utf-8'}),cleanName(sequence.title)+'.'+kind);return;
    }
    if(queueRunning||queueLoading)return;
    queueLoading=true;
    try{
      if(key==='queue-add'){
        if(queue.length>=maximumQueueJobs)throw new Error('Remove a job before adding more than 12 renders.');
        const source=JSON.parse(JSON.stringify(renderSource==='sequence'?readSequence(sequence):readProject(project)));
        if(['iso','dailies'].includes(renderSource)&&!using3D())throw new Error('Activate a 3D stage to make video dailies.');
        const total=renderSource==='sequence'?sequenceFrames(source.clips):renderSource==='scene'?timelineEnd(source):sceneFrames(source);
        if(!total)throw new Error('Add a timeline clip before queuing an export.');
        const begin=renderSource==='scene'?timelineBounds(source).start:0;
        const to=Math.max(begin+1,Math.min(total,reviewEnd??total)),from=Math.min(Math.max(begin,reviewStart),to-1);
        const job=renderJob({id:id(),title:source.title,source,kind:renderSource,output:renderOutput,
          height:exportHeight,rate:renderRate,from,to,state:'queued',added:Date.now(),hdr:renderOutput==='exr'&&includeHDR,
          ...(renderSource==='iso'?{angle:reviewAngle}:{}),
          ...(includeSlate&&renderOutput==='mp4'?{slate:{title:source.title,label:slateText,seconds:slateSeconds}}:{})});
        const {source:snapshot,...meta}=job;
        await api('render-queue/add/'+job.id,JSON.stringify({meta,source:snapshot}));
        queue.push(meta);status('Render queued');
      }else if(key.startsWith('queue-remove-')){
        const job=key.slice(13);await api('render-queue/remove/'+job);queue=queue.filter(item=>item.id!==job);
      }else if(key==='queue-run'){
        queueRunning=true;publishIntelligenceActivity();drawPanel();
        for(const job of queue.filter(j=>j.state!=='done')){
          job.state='rendering';job.message=undefined;await updateQueueState(job);drawPanel();
          try{
            const source=await api('render-queue/get/'+job.id).then(response=>response.json());
            const validated=renderJob({...job,source});
            const saved=validated.output==='exr'?await exportEXR(validated):await exportCut(validated);
            job.state=saved?'done':'queued';
            if(!saved)break;
          }catch(error){
            job.state=canceled?'queued':'failed';job.message=error.message;report(error);
            if(canceled)break;
          }finally{await updateQueueState(job);}
        }
      }else queue=(await api('render-queue/list').then(res=>res.json())).jobs.sort((a,b)=>a.added-b.added).map(job=>job.state==='rendering'?{...job,state:'queued'}:job);
    }finally{
      queueRunning=false;queueLoading=false;publishIntelligenceActivity();
      if(tab==='Queue')drawPanel();
    }
  }

  let dividerId='',snapWall='back';
  function measuredInspector(heading) {
    const set=project.measuredSet;
    const actions='<div class="actions">'+button('New measured set','data-action="set-build"')+
      button('Open set file','data-action="set-open"')+
      button('Import Blender dimensions','data-action="set-import"')+
      (set?button('Save set file','data-action="set-save"'):'')+'</div>';
    if(!set)return heading('Measured Set & Prop Builder',actions);
    const unit=set.units==='metric'?'m':'ft/in';
    const bounds={'set-width':[2,20],'set-depth':[2,20],'set-height':[2,8],'set-grid':[.01,1],
      'door-width':[.5,3],'door-height':[1.5,4],'door-x':[-10,10],'prop-width':[.2,4],'prop-depth':[.2,2],
      'prop-height':[.2,2],'prop-seat':[.15,1.92],'prop-x':[-10,10],'prop-z':[.65,20],
      'divider-x1':[-10,10],'divider-x2':[-10,10],'divider-z1':[.65,20],'divider-z2':[.65,20],
      'divider-height':[.2,8],'divider-thickness':[.03,.5]};
    const length=(label,key,value)=>sliderField(label+' ('+unit+')',key,value,...bounds[key],.01,
      displayLength(value,set.units),set.units);
    const tint=(label,key,value)=>`<label>${label}<input type="color" data-field="${key}" value="${value}"></label>`;
    const door=set.doorway, prop=selectedProp();
    const walls=set.walls ?? {left:true,right:true,back:true};
    const checkbox=(label,key,checked)=>`<label class="inline"><input type="checkbox" data-field="${key}" ${checked?'checked':''}> ${label}</label>`;
    const presetButtons=Object.entries(propPresets).map(([key,preset])=>
      button('Add '+preset.name.toLowerCase(),`data-action="set-add-${key}"`)).join('');
    const room=heading('Measured room',textField('Set name','set-name',set.name,80)+
      select('Dimensions','set-units',[['metric','Meters'],['imperial','Feet and inches']],set.units)+
      '<div class="group">'+length('Room width','set-width',set.width)+length('Room depth','set-depth',set.depth)+
      length('Ceiling height','set-height',set.height)+length('Snap spacing','set-grid',set.grid)+
      tint('Wall color','set-wallColor',set.wallColor)+tint('Floor color','set-floorColor',set.floorColor)+'</div>'+
      checkbox('Left wall','wall-left',walls.left)+checkbox('Right wall','wall-right',walls.right)+
      checkbox('Back wall','wall-back',walls.back));
    const doorControls=walls.back?heading('Back wall doorway',
      checkbox('Include doorway','door-enabled',door.enabled)+
      (door.enabled?'<div class="group">'+length('Doorway width','door-width',door.width)+
        length('Doorway height','door-height',door.height)+length('Doorway from center','door-x',door.x)+'</div>':'')):'';
    const dividers=set.dividers??[], divider=dividers.find(item=>item.id===dividerId)??dividers[0];
    const partitions=heading('Freeform walls',
      '<div class="actions">'+button('Add wall segment','data-action="set-divider-add"')+
      (divider?button('Remove wall segment','data-action="set-divider-remove"'):'')+'</div>'+
      (divider?select('Wall segment','divider-choice',dividers.map(item=>[item.id,item.name]),divider.id)+
        textField('Wall segment name','divider-name',divider.name,80)+
        '<div class="group">'+length('Wall start X','divider-x1',divider.x1)+length('Wall start depth','divider-z1',divider.z1)+
        length('Wall end X','divider-x2',divider.x2)+length('Wall end depth','divider-z2',divider.z2)+
        length('Wall height','divider-height',divider.height)+length('Wall thickness','divider-thickness',divider.thickness)+
        tint('Wall segment color','divider-color',divider.color)+'</div>':''));
    const wallChoices=['left','right','back'].filter(side=>walls[side]).map(side=>[side,side[0].toUpperCase()+side.slice(1)+' wall'])
      .concat(dividers.map(item=>[item.id,item.name]));
    const propControls=heading('Furniture','<div class="actions">'+presetButtons+'</div>'+
      (prop?select('Prop','prop-choice',set.props.map(item=>[item.id,item.name]),prop.id)+textField('Prop name','prop-name',prop.name,80)+
        '<div class="group">'+length('Prop width','prop-width',prop.width)+length('Prop depth','prop-depth',prop.depth)+
        length('Prop height','prop-height',prop.height)+(prop.kind==='chair'?length('Seat height','prop-seat',prop.seat):'')+
        length('From room center','prop-x',prop.x)+length('From camera wall','prop-z',prop.z)+
        tint('Furniture color','prop-color',prop.color)+field('Prop yaw (°)','prop-yaw',prop.yaw??0,-180,180,1)+'</div>'+
        (prop.kind==='sign'?textField('Sign text','prop-lettering',prop.lettering,80)+tint('Sign ink','prop-ink',prop.ink)+
          select('Sign recipe','prop-recipe',[['wayfinding','Wayfinding'],['plaque','Plaque'],['theater','Theater'],['neon','Neon']],prop.recipe):'')+
        (wallChoices.length?select('Wall snap target','prop-wallTarget',wallChoices,snapWall)+
          button('Snap prop to wall','data-action="set-wall-snap"'):'')+
        '<div class="actions">'+button('Snap prop to grid','data-action="set-snap"')+
        button('Remove prop','data-action="set-remove"')+'</div>':''));
    return actions+room+doorControls+partitions+propControls;
  }

  function changeMeasuredSet(key,input) {
    const current=project.measuredSet;
    const [group,field]=key.split('-');
    if(key==='prop-choice'){propId=input.value;drawPanel();return;}
    if(key==='divider-choice'){dividerId=input.value;drawPanel();return;}
    if(key==='prop-wallTarget'){snapWall=input.value;return;}
    const prop=selectedProp();
    const next={...current,doorway:{...current.doorway},props:current.props.map(item=>({...item})),
      dividers:(current.dividers??[]).map(item=>({...item}))};
    if(group==='wall')next.walls={left:true,right:true,back:true,...current.walls,[field]:input.checked};
    const target=group==='door'?next.doorway:group==='prop'?next.props.find(item=>item.id===prop.id):
      group==='divider'?next.dividers.find(item=>item.id===dividerId)??next.dividers[0]:next;
    const textFields=['name','units','wallColor','floorColor','color','lettering','ink','recipe'];
    try{
      if(group!=='wall')target[field]=field==='enabled'?input.checked:textFields.includes(field)?input.value.trim():
        field==='yaw'?Number(input.value):parseLength(input.value,current.units);
      project.measuredSet=validateSet(next);
    } catch(error){drawPanel();throw error;}
    stop();mark();redraw();
  }

  async function setAction(key) {
    const current=project.measuredSet;
    if(key==='set-import'){$('dimension-preset-file').click();return;}
    if(key==='set-open'){
      if(!current||confirm('Replace the measured set in this project?'))$('measured-set-file').click();
      return;
    }
    if(key==='set-save'){
      if(!current)throw new Error('Build or open a measured set first.');
      const data=new Blob([JSON.stringify({format:'lightek.set',version:1,set:current},null,2)],{type:'application/json'});
      if(await download(data,cleanName(current.name)+'.ltkset'))status('Set file saved');
      return;
    }
    if(key==='set-build'){
      if(current&&!confirm('Replace the measured set with an empty room?'))return;
      project.measuredSet=blankSet();propId=null;
    } else if(current) {
      const prop=selectedProp();
      const next={...current,props:[...current.props],dividers:[...(current.dividers??[])]};
      if(key==='set-divider-add'){
        dividerId=id();
        next.dividers.push({id:dividerId,name:'Partition '+(next.dividers.length+1),x1:-current.width/4,
          x2:current.width/4,z1:current.depth*.75,z2:current.depth*.75,height:current.height*.88,thickness:.08,color:current.wallColor});
      }
      if(key==='set-divider-remove'){
        const divider=next.dividers.find(item=>item.id===dividerId)??next.dividers[0];
        next.dividers=next.dividers.filter(item=>item!==divider);
      }
      if(key==='set-wall-snap'&&prop){
        const picked=next.dividers.find(item=>item.id===snapWall)??snapWall;
        const wall=typeof picked==='object'||['left','right','back'].includes(picked)&&next.walls?.[picked]!==false?
          picked:['left','right','back'].find(side=>next.walls?.[side]!==false)??next.dividers[0];
        if(!wall)throw new Error('Add a wall before snapping.');
        next.props=next.props.map(item=>item===prop?snapPropWall(next,prop,wall):item);
      }
      if(key==='set-snap'&&prop)next.props=next.props.map(item=>item===prop?snapProp(next,prop):item);
      if(key==='set-remove'&&prop)next.props=next.props.filter(item=>item!==prop);
      if(key.startsWith('set-add-')){
        const kind=key.slice(8), preset=propPresets[kind];
        if(!preset)return;
        const item=placeProp(next,{...preset,kind,id:id()});
        next.props.push(item);
        propId=item.id;
      }
      project.measuredSet=validateSet(next);
    }
    stop();mark();redraw();
  }

  function cameraFocus(shot) {
    const focus=shot.focus;
    const heading='<h3 id="focus-heading" tabindex="-1">Focus</h3>';
    const enabled=`<label class="inline"><input type="checkbox" data-field="focus-enabled" ${focus?'checked':''}> Enable selective focus</label>`;
    if(!focus)return heading+enabled;
    const subjects=[['','Set'],...visibleCast().map(actor=>[actor.id,actor.name])];
    return heading+enabled+select('Focus from','focus-from',subjects,focus.from)+
      select('Focus to','focus-to',subjects,focus.to)+
      '<div class="group">'+field('Rack start after cut (s)','focus-start',focus.start,0,60,1/fps)+
      field('Rack duration (s)','focus-duration',focus.duration,1/fps,60,1/fps)+
      field('Defocus amount (%)','focus-strength',focus.strength,0,100,1)+'</div>';
  }

  function lightingPanel(heading) {
    const shot=selectedShot(), actor=selectedActor(), cast=shot.lighting?.cast ?? {};
    const light=actor&&Object.prototype.hasOwnProperty.call(cast,actor.id)?cast[actor.id]:neutralLight;
    const practical=shot.lighting?.practical;
    const color=(label,key,value)=>`<label>${label}<input type="color" data-field="${key}" value="${value}"></label>`;
    return heading('Lighting',select('Shot','shot',project.shots.map(shot=>[shot.id,shot.name]),shot.id)+
      (actor?select('Actor','actor',visibleCast().map(actor=>[actor.id,actor.name]),actor.id):''))+
      (actor?heading('Actor-follow lighting',select('Key direction','light-side',[['left','Screen left'],['right','Screen right']],light.side)+
        '<div class="group">'+field('Key level (%)','light-key',light.key,0,100,1)+
        field('Fill level (%)','light-fill',light.fill,0,100,1)+
        field('Exposure adjustment','light-exposure',light.exposure,-100,100,1)+
        color('Key color','light-color',light.color)+'</div>'+
        (light!==neutralLight?'<div class="actions">'+button('Reset actor lighting','data-action="light-reset"')+'</div>':'')):'')+
      heading('Set practical',`<label class="inline"><input type="checkbox" data-field="practical-enabled" ${practical?'checked':''}> Enable practical light</label>`+
        (practical?'<div class="group">'+field('Practical level (%)','practical-intensity',practical.intensity,0,100,1)+
          field('Practical X (%)','practical-x',practical.x,0,100,1)+field('Practical Y (%)','practical-y',practical.y,0,100,1)+
          field('Practical radius (%)','practical-radius',practical.radius,5,75,1)+
          color('Practical color','practical-color',practical.color)+'</div>':''));
  }

  const selectedCinemaParts=new Map();
  function cinemaRigFields(clip,p,i){
    const rig=p.characterRig,partKey=clip.id+':'+p.id,which=Math.min(rig.parts.length-1,selectedCinemaParts.get(partKey)??0),part=rig.parts[which],w=rig.canvas.w,h=rig.canvas.h;
    return '<details><summary>Character components</summary>'+
      select('Component','sequence-cinema-partSelect-'+i,rig.parts.map((part,j)=>[j,part.name]),which)+
      field('Component X','sequence-cinema-partX-'+i,part.x,-w,w,1)+field('Component Y','sequence-cinema-partY-'+i,part.y,-h,h,1)+
      field('Component width','sequence-cinema-partW-'+i,part.w,1,w,1)+field('Component height','sequence-cinema-partH-'+i,part.h,1,h,1)+
      field('Layer order','sequence-cinema-partZ-'+i,part.z,-100,100,1)+
      button('Export character rig','data-action="sequence-cinema-rigExport-'+i+'"')+
      button('Replace character rig','data-action="sequence-cinema-rigImport-'+i+'"')+'</details>';
  }
  function sequencePanel(heading) {
    const clip=selectedClip();
    const index=clip?sequence.clips.indexOf(clip):-1;
    const actions='<div class="actions">'+button('Add current scene','data-action="sequence-add"')+
      button('Insert approved Lightek ident','data-action="sequence-ident"')+button('Vault to Horizon','data-action="sequence-vault"')+button('Import scenes','data-action="sequence-import"')+button('New sequence','data-action="sequence-new"')+'</div>';
    const order=clip?select('Sequence clip','sequence-select',sequence.clips.map((entry,i)=>[entry.id,`${i+1}. ${entry.name}`]),clip.id)+
      textField('Clip name','sequence-name',clip.name,100)+
      textField('Editorial media reference','sequence-media',clip.mediaName??'',350)+
      '<div class="group">'+field('Source in (frames)','sequence-in',clip.inFrame,0,clip.outFrame-1,1)+
      field('Source out (exclusive)','sequence-out',clip.outFrame,clip.inFrame+1,sceneFrames(clip.scene),1)+'</div>'+
      '<div class="actions">'+button('Move earlier',`data-action="sequence-up" ${index===0?'disabled':''}`)+
      button('Move later',`data-action="sequence-down" ${index===sequence.clips.length-1?'disabled':''}`)+
      button('Open scene copy','data-action="sequence-edit"')+button('Remove clip','data-action="sequence-remove"')+'</div>':'';
    const cinema=clip?.scene.motionGraphics?.cards?.length===1&&clip.scene.motionGraphics.cards[0].kind==='cinema'?clip.scene.motionGraphics.cards[0]:null;
    const optics=cinema?heading('Cinema shot', '<p>'+escapeHTML(clip.scene.musicVideoDirection?.shot??'Multiplane')+' · '+cinema.planes.length+' image planes</p>'+
      (clip.scene.musicVideoDirection?.directive?'<p>'+escapeHTML(clip.scene.musicVideoDirection.directive)+'</p>':'')+'<div class="group">'+field('Start zoom','sequence-cinema-zoom0',cinema.camera[0].zoom,.5,3,.02)+
      field('End zoom','sequence-cinema-zoom1',cinema.camera[cinema.camera.length-1].zoom,.5,3,.02)+
      field('Start camera X','sequence-cinema-x0',cinema.camera[0].x,0,1,.01)+
      field('End camera X','sequence-cinema-x1',cinema.camera[cinema.camera.length-1].x,0,1,.01)+
      field('Start camera Y','sequence-cinema-y0',cinema.camera[0].y,0,1,.01)+field('End camera Y','sequence-cinema-y1',cinema.camera[cinema.camera.length-1].y,0,1,.01)+'</div>'+
      (cinema.optics?'<div class="group"><small>Lens / camera movement</small>'+field('Focus start depth','sequence-cinema-focus0',cinema.optics.focus[0].depth,0,2,.01)+field('Focus end depth','sequence-cinema-focus1',cinema.optics.focus[cinema.optics.focus.length-1].depth,0,2,.01)+field('Defocus aperture','sequence-cinema-aperture',cinema.optics.focus[0].aperture,0,1,.02)+field('Handheld','sequence-cinema-handheld',cinema.optics.handheld??0,0,.02,.001)+field('Orbit drift','sequence-cinema-orbit',cinema.optics.orbit??0,0,.3,.005)+'</div>':'')+
      (clip.scene.musicVideoDirection?.hookCues??[]).map((cue,i)=>'<div class="group"><small>'+escapeHTML(cue.name)+' · '+(cue.verified?'reviewed':'timing unverified')+'</small>'+field('Hook time (shot seconds)','sequence-cinema-hook-'+i,cue.at,0,cinema.seconds,.05)+button('Seek to hook','data-action="sequence-cinema-hookSeek-'+i+'"')+button(cue.verified?'Mark unreviewed':'Confirm timing after listening','data-action="sequence-cinema-hookVerify-'+i+'"')+'</div>').join('')+
      (cinema.lightCues??[]).filter(q=>q.kind!=='dust').map(q=>'<div class="group"><small>'+escapeHTML(q.kind)+'</small>'+field('Cue time','sequence-cinema-cueAt-'+cinema.lightCues.indexOf(q),q.at,0,cinema.seconds,.05)+field('Intensity','sequence-cinema-cueAmount-'+cinema.lightCues.indexOf(q),q.amount,0,1,.025)+'</div>').join('')+
      cinema.planes.map((p,i)=>'<div class="group"><small>'+escapeHTML(p.id)+'</small>'+
        field('Depth','sequence-cinema-depth-'+i,p.depth,0,2,.01)+field('Horizontal position','sequence-cinema-planeX-'+i,p.x,-.5,1.5,.01)+
        field('Vertical position','sequence-cinema-planeY-'+i,p.y,-.5,1.5,.01)+field('Start opacity','sequence-cinema-opacity-'+i,p.performance[0].opacity,0,1,.02)+
        field('End opacity','sequence-cinema-endOpacity-'+i,p.performance[p.performance.length-1].opacity,0,1,.02)+
        (p.characterRig?field('Motion speed','sequence-cinema-rate-'+i,p.motionRate??1,.1,3,.05)+cinemaRigFields(clip,p,i):button('Replace image','data-action="sequence-cinema-replace-'+i+'"'))+
        (p.planeFX?field('Effect strength','sequence-cinema-fx-'+i,p.planeFX.amount,0,1,.025)+field('Effect rate','sequence-cinema-fxRate-'+i,p.planeFX.rate,.01,20,.05):'')+button('Remove plane','data-action="sequence-cinema-remove-'+i+'" '+(cinema.planes.length<=1||p.id===cinema.staffGlow?.plane?'disabled':''))+'</div>').join('')+
      button('Add image plane','data-action="sequence-cinema-add" '+(cinema.planes.length>=24?'disabled':''))+
      (clip.scene.musicVideoDirection?'<p>'+clip.scene.musicVideoDirection.markers.length+' four-bar markers · '+(cinema.pulses?.length??0)+' measured bass attacks · master offset '+clip.scene.musicSession.pictureOffset.toFixed(2)+' s</p>':'')):'';

    return heading('Sequence',textField('Sequence name','sequence-title',sequence.title,100)+actions)+optics+
      (clip?heading('Selected clip',order):'')+
      heading('Editorial tracks',tracksPanel());
  }

  function tracksPanel(){
    if(!sequence.clips.length)return '';
    const editorial=sequence.editorial;
    if(!editorial?.tracks.some(track=>track.kind==='Video'))
      return button('Edit independent tracks','data-action="track-enable"');
    const track=editorial.tracks[trackIndex]??editorial.tracks[0], item=track.clips[trackClip];
    const frameLimit=editLimits(sequence).frames;
    return select('Editorial track','track-select',editorial.tracks.map(({name,kind},i)=>[i,name+' · '+kind]),editorial.tracks.indexOf(track))+
      textField('Track name','track-name',track.name,100)+
      '<div class="actions">'+button('Add picture track','data-action="track-add-Video"')+
      button('Add audio track','data-action="track-add-Audio"')+
      button('Remove editorial track','data-action="track-remove"')+'</div>'+
      (item?select('Track clip','track-clip',track.clips.map((clip,i)=>[i,clip.name]),trackClip)+
        select('Linked scene','track-source',editorial.sources.map((source,i)=>[i,source.mediaName]),item.source)+
        '<div class="group">'+field('Record start frame','track-start',item.start,0,frameLimit-1,1)+
        field('Record end frame','track-end',item.end,item.start+1,frameLimit,1)+
        field('Source start frame','track-in',item.inFrame,0,sceneFrames(editorial.sources[item.source].scene)-1,1)+'</div>':'')+
      '<div class="actions">'+button('Insert selected scene at playhead','data-action="track-insert"')+
      (item?button('Remove track clip','data-action="track-delete"'):'')+'</div>';
  }

  async function changeTracks(editorial,selectedTrack,selectedItem){
    const previous=sequence;
    try{
      const next=applyEditorialTracks(previous,editorial,id);
      await loadWorkspaceArt(project,next);
      if(previous!==sequence||exporting)return;
      trackIndex=selectedTrack;trackClip=selectedItem;
      sequenceChanged(next,null,true);
    }catch(error){drawPanel();throw error;}
  }

  function trackField(key,input,n){
    const editorial=editableTrackDocument(sequence);
    if(key==='track-select'){trackIndex=n;trackClip=0;timeline();drawPanel();return;}
    if(key==='track-clip'){
      trackClip=n;
      seek(editorial.tracks[trackIndex].clips[n].start);
      timeline();drawPanel();return;
    }
    const track=editorial.tracks[trackIndex];
    const updated={...track,clips:track.clips.slice()};
    editorial.tracks[trackIndex]=updated;
    if(key==='track-name'){
      const name=input.value.trim();
      if(!name){drawPanel();throw new Error('Enter a track name.');}
      updated.name=name;
      return changeTracks(editorial,trackIndex,trackClip);
    }
    const original=updated.clips[trackClip],item={...original};
    if(key==='track-source')item.source=n;
    if(key==='track-in')item.inFrame=Math.round(n);
    if(key==='track-end')item.end=Math.round(n);
    if(key==='track-start'){
      item.start=Math.round(n);
      item.end=item.start+original.end-original.start;
    }
    updated.clips[trackClip]=item;
    updated.clips.sort((a,b)=>a.start-b.start);
    return changeTracks(editorial,trackIndex,updated.clips.indexOf(item));
  }

  function trackAction(key){
    const edit=editableTrackDocument(sequence);
    if(key==='track-enable')return changeTracks(edit,0,0);
    if(key.startsWith('track-add-')){
      const kind=key.slice(10),i=edit.tracks.length;
      edit.tracks.push({kind,name:(kind==='Video'?'Picture':'Audio')+' '+(i+1),clips:[]});
      return changeTracks(edit,i,0);
    }
    if(key==='track-remove'){
      const next=edit.tracks.filter((_,i)=>i!==trackIndex);
      if(!next.some(track=>track.kind==='Video'))throw new Error('Keep a picture track for this sequence.');
      return changeTracks({...edit,tracks:next},Math.min(trackIndex,next.length-1),0);
    }
    const track={...edit.tracks[trackIndex]};
    track.clips=track.clips.slice();
    edit.tracks[trackIndex]=track;
    if(key==='track-delete'){
      track.clips.splice(trackClip,1);
      return changeTracks(edit,trackIndex,Math.max(0,Math.min(trackClip,track.clips.length-1)));
    }
    const clip=selectedClip(),start=sequenceFrame;
    const media=editableCuts(sequence)[sequence.clips.indexOf(clip)].media;
    let source=edit.sources.findIndex(candidate=>candidate.scene===clip.scene&&candidate.mediaName===media);
    if(source<0){source=edit.sources.length;edit.sources.push({scene:clip.scene,mediaName:media});}
    const next=track.clips.find(item=>item.start>start);
    const end=Math.min(start+clip.outFrame-clip.inFrame,next?.start??Infinity,frameCount());
    if(end<=start)throw new Error('Place the playhead before the end of the sequence.');
    const item={name:clip.name,source,start,end,inFrame:clip.inFrame};
    track.clips.push(item);track.clips.sort((a,b)=>a.start-b.start);
    return changeTracks(edit,trackIndex,track.clips.indexOf(item));
  }

  function sequenceChanged(next,selected,preserveTracks=false) {
    if(!preserveTracks&&next.editorial&&sequence.clips!==next.clips){
      next={...next,editorial:{...next.editorial,tracks:next.editorial.tracks.filter(track=>track.kind==='Audio')}};
    }
    sequence=next;positions=clipPositions(next.clips);clipId=selected;
    const entry=positions.find(({clip})=>clip.id===selected);
    sequenceFrame=entry?.start??(preserveTracks?Math.min(sequenceFrame,Math.max(0,sequenceFrames(next.clips)-1)):0);
    sequenceDirty=true;lomSequence?.changed();
    stop();redraw();status('Unsaved sequence changes');
  }

  function sequenceField(key,input,n) {
    if(key.startsWith('sequence-cinema-')){
      const clip=selectedClip();if(!clip)throw Error('Choose a shot.');
      const scene=JSON.parse(JSON.stringify(clip.scene)),card=scene.motionGraphics?.cards?.[0];
      if(card?.kind!=='cinema')throw Error('Choose a cinema shot.');
      const k=key.slice('sequence-cinema-'.length);
      if(k.startsWith('partSelect-')){const p=card.planes[Number(k.split('-')[1])];if(!p?.characterRig||!Number.isInteger(n)||!p.characterRig.parts[n])throw Error('Choose a component.');selectedCinemaParts.set(clip.id+':'+p.id,n);drawPanel();return;}
      if(/^(zoom|x|y)[01]$/.test(k)){const part=k.slice(0,-1),index=k.endsWith('0')?0:card.camera.length-1;card.camera[index][part]=n;}
      else if(card.optics&&/^focus[01]$/.test(k)){card.optics.focus[k.endsWith('0')?0:card.optics.focus.length-1].depth=n;}
      else if(card.optics&&k==='aperture'){for(const q of card.optics.focus)q.aperture=n;}
      else if(card.optics&&['handheld','orbit'].includes(k)){card.optics[k]=n;}
      else if(k.startsWith('hook-')){
        const q=scene.musicVideoDirection?.hookCues?.[Number(k.split('-')[1])];if(!q)throw Error('Choose a vocal hook.');
        const cue=card.lightCues?.find(c=>Math.abs(c.at-q.at)<.001&&c.kind==='flare');if(cue)cue.at=n;
        if(card.endTitle&&Math.abs(card.endTitle.at-q.at)<.001)card.endTitle.at=n;
        q.at=n;q.verified=false;
      }
      else if(/^cue(At|Amount)-/.test(k)){const q=card.lightCues?.[Number(k.split('-')[1])];if(!q)throw Error('Choose a light cue.');
        if(k.startsWith('cueAt')){const linked=scene.musicVideoDirection?.hookCues?.find(c=>Math.abs(c.at-q.at)<.001);if(linked){linked.at=n;linked.verified=false;}q.at=n;}else q.amount=n;}
      else {const [part,i]=k.split('-'),plane=card.planes[Number(i)];if(!plane)throw Error('Choose a plane.');
        if(part==='depth')plane.depth=n;else if(part==='planeX')plane.x=n;else if(part==='planeY')plane.y=n;
        else if(/^part[XYWHZ]$/.test(part)&&plane.characterRig){const r=plane.characterRig,chosen=Math.min(r.parts.length-1,selectedCinemaParts.get(clip.id+':'+plane.id)??0);r.parts[chosen][part.slice(-1).toLowerCase()]=n;validateChibiRig(r);}else if(part==='rate'&&plane.characterRig)plane.motionRate=n;else if(part==='fx'&&plane.planeFX)plane.planeFX.amount=n;else if(part==='fxRate'&&plane.planeFX)plane.planeFX.rate=n;else if(part==='opacity')plane.performance[0].opacity=n;else if(part==='endOpacity')plane.performance[plane.performance.length-1].opacity=n;else throw Error('Unsupported plane adjustment.');}
      readProject(scene);
      sequenceChanged(readSequence({...sequence,clips:sequence.clips.map(c=>c.id===clip.id?{...c,scene}:c)}),clip.id,true);
      return;
    }
    const clip=selectedClip();
    if(key==='sequence-select'){
      clipId=input.value;
      jump(positions.find(entry=>entry.clip.id===clipId).start/fps);
      redraw();return;
    }
    if(key==='sequence-media'){
      const changed={...clip},name=input.value.trim();
      if(name)changed.mediaName=name;else delete changed.mediaName;
      const next={...sequence,clips:sequence.clips.map(item=>item===clip?changed:item)};
      readSequence(next);sequenceChanged(next,clip.id);return;
    }
    if(key==='sequence-title'||key==='sequence-name'){
      const value=input.value.trim();
      if(!value){drawPanel();throw new Error('Enter a name.');}
      if(key==='sequence-title')sequence={...sequence,title:value};
      else{
        const next={...sequence,clips:sequence.clips.map(item=>item===clip?{...item,name:value}:item)};
        sequenceChanged(next,clip.id);return;
      }
      sequenceDirty=true;lomSequence?.changed();redraw();status('Unsaved sequence changes');return;
    }
    const changed={...clip};
    const field=key==='sequence-in'?'inFrame':'outFrame';
    changed[field]=Math.round(n);
    const next={...sequence,clips:sequence.clips.map(item=>item===clip?changed:item)};
    if(sequenceFrames(next.clips)>editLimits(next).frames){drawPanel();throw new Error('This trim exceeds the edit’s duration limit.');}
    sequenceChanged(next,clip.id);
  }

  function sequenceBlob(cut) {
    const blob=new Blob([JSON.stringify(cut)],{type:'application/json'});
    if(blob.size>documentBytes)throw new Error('This sequence exceeds the 96 MB save limit.');
    return blob;
  }

  function appendScenes(scenes) {
    const added=scenes.map(scene=>({id:id(),name:scene.scene,inFrame:0,outFrame:Math.max(1,timelineEnd(scene)),scene}));
    const next={...sequence,clips:[...sequence.clips,...added]};
    readSequence(next);sequenceBlob(next);
    return {next,added};
  }

  async function approvedIdent(){
    const resp=await fetch('assets/production/lightek-approved-opening.ltkstudio');
    if(!resp.ok)throw Error('The bundled approved opening is missing. Rebuild Studio from the repository.');
    const doc=readProject(await resp.json());
    if(doc.sequenceRole?.role!=='opening'||doc.motionGraphics?.cards[0]?.kind!=='guardian')throw Error('Invalid approved opening master.');
    return caps.lom?readProject((await lomSend({action:'registerTemplate',document:doc})).document):doc;
  }

  let pendingCinemaPlane=null;
  async function sequenceAction(key) {
    if(sequenceLoading)return;
    if(key.startsWith('sequence-cinema-')){
      const clip=selectedClip(),card=clip?.scene?.motionGraphics?.cards?.[0];if(card?.kind!=='cinema')throw Error('Choose a cinema shot.');
      if(/^sequence-cinema-hook(Seek|Verify)-/.test(key)){
        const index=Number(key.split('-').pop()),q=clip.scene.musicVideoDirection?.hookCues?.[index];if(!q)throw Error('Choose a vocal hook.');
        if(key.includes('hookSeek')){const pos=positions.find(x=>x.clip.id===clip.id);if(pos)jump(pos.start/fps+q.at);return;}
        const scene=JSON.parse(JSON.stringify(clip.scene));scene.musicVideoDirection.hookCues[index].verified=!q.verified;readProject(scene);
        sequenceChanged(readSequence({...sequence,clips:sequence.clips.map(c=>c.id===clip.id?{...c,scene}:c)}),clip.id,true);return;
      }
      if(key.startsWith('sequence-cinema-rigExport-')){const p=card.planes[Number(key.split('-').pop())];if(!p?.characterRig)throw Error('Choose a character rig.');await download(new Blob([JSON.stringify(p.characterRig)],{type:'application/json'}),p.id+'.chibirig');return;}
      if(key.startsWith('sequence-cinema-rigImport-')){const index=Number(key.split('-').pop());if(!card.planes[index]?.characterRig)throw Error('Choose a character rig.');pendingCinemaPlane={clip:clip.id,cut:sequence,index,rig:true};$('vault-rig-file').click();return;}
      if(key.startsWith('sequence-cinema-remove-')){
        const n=Number(key.split('-').pop());if(card.planes.length<=1||!card.planes[n]||card.planes[n].id===card.staffGlow?.plane)throw Error('Keep the anchored subject plane.');
        const scene=JSON.parse(JSON.stringify(clip.scene));scene.motionGraphics.cards[0].planes.splice(n,1);readProject(scene);
        sequenceChanged(readSequence({...sequence,clips:sequence.clips.map(c=>c.id===clip.id?{...c,scene}:c)}),clip.id,true);return;
      }
      const index=key==='sequence-cinema-add'?-1:Number(key.split('-').pop());
      if(index===-1?card.planes.length>=24:!card.planes[index])throw Error('Choose an available plane.');
      pendingCinemaPlane={clip:clip.id,cut:sequence,index};$('vault-plane-file').click();return;
    }
    if(key==='sequence-vault'){$('vault-master-file').click();return;}
    if(key==='sequence-import'){$('sequence-scenes-file').click();return;}
    if(key==='sequence-ident'){
      if(sequence.editorial)throw Error('Insert the opening before creating independent editorial tracks, or import the opening as a scene and place it manually.');
      const cut=sequence,current=project,doc=await approvedIdent();
      if(sequence!==cut||project!==current||exporting||sequenceLoading)return;
      if(cut.clips.some(c=>c.scene.sequenceRole?.revision===doc.sequenceRole.revision))throw Error('The approved opening is already in this cut.');
      const entry={id:id(),name:'Lightek studio ident',scene:doc,inFrame:0,outFrame:sceneFrames(doc)};
      const next=readSequence({...cut,clips:[entry,...cut.clips]});sequenceBlob(next);
      await loadWorkspaceArt(project,next);
      if(sequence!==cut||project!==current||exporting||sequenceLoading)return;
      sequenceChanged(next,entry.id);return;
    }
    if(key==='sequence-new'){
      if(sequenceDirty&&!confirm('Replace the sequence and discard unsaved sequence changes?'))return;
      await loadWorkspaceArt(project,blankSequence());
      await lomSequence?.flush();lomSequence?.reset();
      sequence=blankSequence();positions=[];sequenceFrame=0;clipId=null;sequenceDirty=false;
      stop();redraw();status('New sequence');return;
    }
    if(key==='sequence-add'){
      const {next,added}=appendScenes([JSON.parse(JSON.stringify(project))]);
      sequenceChanged(next,added[0].id);return;
    }
    const clip=selectedClip();
    if(!clip)return;
    if(key==='sequence-edit'){
      if(dirty&&!confirm('Open a copy and discard unsaved changes in the scene editor?'))return;
      await showProject(JSON.parse(JSON.stringify(clip.scene)));
      mark();status('Scene copy opened · the sequence clip is unchanged');return;
    }
    const clips=sequence.clips.slice(), i=clips.indexOf(clip);
    if(key==='sequence-remove'){
      clips.splice(i,1);
      const next={...sequence,clips};
      await loadWorkspaceArt(project,next);
      sequenceChanged(next,clips[Math.min(i,clips.length-1)]?.id);
    } else {
      const to=i+(key==='sequence-up'?-1:1);
      if(to<0||to>=clips.length)return;
      [clips[i],clips[to]]=[clips[to],clips[i]];
      sequenceChanged({...sequence,clips},clip.id);
    }
  }

  function directorPanel(heading) {
    if(directorDraft?.lom){
      const d=directorDraft.lom,stale=directorDraft.revision!==projectRevision;
      return heading('Nevaeh · Object production',
        '<p>Preview the evaluated scene in the monitor. The screenplay and inherited rigs are pinned to their database revisions; your original project is unchanged.</p>'+
        '<p>'+d.graph.nodes.length+' evaluated nodes · '+d.document.shots.length+' camera cuts · '+d.document.actors.length+' characters · '+d.document.lines.length+' dialogue lines awaiting recordings.</p>'+
        '<details><summary>Lightek workflow</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+escapeHTML(d.program)+'</pre></details>'+
        (stale?'<p>The source project changed. Discard this draft and plan again.</p>':'')+
        '<div class="actions">'+button('Create database production','data-action="director-apply" '+(directorBusy||stale?'disabled':''))+
        button('Discard draft','data-action="director-discard"')+'</div>');
    }
    const hasGrannyPack=project.productionPack?.segments?.[0]?.screenplay?.heading?.includes('CASTARA');
    const objectProduction=caps.lomProcedures&&hasGrannyPack&&!directorDraft?heading('Object production',
      '<p>Nevaeh evaluates the screenplay, rig inheritance, motion and camera graph locally.</p>'+
      (lomCastChoices.length?select('Source cast project','director-lom-cast',lomCastChoices.map(x=>[x.id,x.title]),lomCastProject):'')+
      button('Choose stored cast','data-action="director-lom-casts" '+(directorBusy?'disabled':''))+
      button('Create and animate Scene 01','data-action="director-lom-plan" '+(directorBusy?'disabled':''))):'';
    const parsed=parseScreenplay(project.planning?.script ?? '');
    const source=parsed.scenes.length?(directorSource||'script'):'timeline';
    const inputs=select('Scene source','director-source',
      [['timeline','Current timeline'],...(parsed.scenes.length?[['script','Screenplay scene']]:[])],source)+
      (source==='script'?select('Screenplay scene','director-scene',
        parsed.scenes.map((scene,i)=>[i,`${i+1}. ${scene.heading}`]),Math.min(directorScene,parsed.scenes.length-1)):'')+
      select('Interpret with','director-mode',[['studio','Studio commands'],['model','Local Ollama · '+caps.nevaehModel]],directorMode)+
      `<label>Direction<textarea id="director-request" aria-label="Direction" maxlength="600" rows="4" placeholder="Stage Nevaeh and Havic, and put the reaction shot after Havic’s line.">${escapeHTML(directorRequest)}</textarea></label>`+
      '<div class="actions">'+button(directorBusy?'Drafting…':'Draft scene','data-action="director-build" '+(directorBusy?'disabled':''))+'</div>';
    const productionScene=directorDraft?.production?directorDraft.scene:project;
    const production=heading('LMMI production',
      (source==='script'?field('Production duration (seconds)','director-production-seconds',productionSeconds,5,60,1)+
        button('Draft production from screenplay','data-action="director-production" '+(directorBusy?'disabled':'')):'')+
      (!directorDraft&&project.storyboard?.blocks.length?
        button('Generate aligned dialogue with system voices','data-action="director-production-dialogue" '+(directorBusy?'disabled':'')):'')+
      '<ul>'+productionReadiness(productionScene,caps).map(([name,state])=>
        '<li><strong>'+escapeHTML(name)+'</strong> · '+escapeHTML(state)+'</li>').join('')+'</ul>');
    if(!directorDraft)return heading('Nevaeh',inputs)+objectProduction+production;
    const {scene,source:method,marks,cutId,line,cutMinFrame,performance,performanceLine}=directorDraft;
    const stale=directorDraft.revision!==projectRevision;
    const cut=scene.shots.find(item=>item.id===cutId);
    const review=marks.map(id=>{
      const actor=scene.actors.find(item=>item.id===id);
      return field(actor.name+' horizontal mark (%)','director-mark-'+id,Number((actor.x*100).toFixed(2)),0,100,1);
    }).join('')+
      (cut?select('Reaction target','director-target',scene.actors.map(actor=>[actor.id,actor.name]),cut.target)+
        field('Reaction cut (frame)','director-cut',Math.round(cut.start*fps),cutMinFrame,sceneFrames(scene)-1,1)+
        `<p>Reaction follows dialogue line ${line}.</p>`:'')+
      (performance?heading('Performance',
        '<p>'+escapeHTML(scene.lines.find(line=>line.id===performanceLine).text)+'</p>'+
        select('Directed delivery','director-performance-delivery',expressionOptions,performance.delivery)+
        select('Listener gaze','director-performance-look',[['natural','Natural'],['notice','Notice, then speaker']],performance.look)+
        field('Listener hold (seconds)','director-performance-hold',performance.hold,0,4,.125)): '')+
      (method==='script'?'<p>Applying this draft replaces the timeline with the selected screenplay scene.</p>':'')+
      (stale?'<p>The source scene changed. Draft again to apply an updated version.</p>':'')+
      '<div class="actions">'+button('Apply draft','data-action="director-apply" '+(stale||directorBusy?'disabled':''))+
      button('Save draft copy','data-action="director-save"')+button('Discard draft','data-action="director-discard"')+'</div>';
    return heading('Nevaeh',inputs)+production+heading('Draft review',review);
  }

  function directorField(key,input,n) {
    if(key==='director-lom-cast'){lomCastProject=input.value;return;}
    if(key==='director-source'){directorSource=input.value;drawPanel();return;}
    if(key==='director-scene'){directorScene=n;return;}
    if(key==='director-mode'){directorMode=input.value;return;}
    if(key==='director-production-seconds'){productionSeconds=n;return;}
    if(!directorDraft)return;
    const {scene,cutId}=directorDraft;
    if(key.startsWith('director-performance-')){
      const name=key.slice(21);
      const next={...directorDraft.performance,[name]:name==='hold'?n:input.value};
      try{
        applyPerformance(scene,next,directorDraft.original);
        directorDraft.performance=next;
      }catch(error){drawPanel();throw error;}
    } else if(key.startsWith('director-mark-')){
      const actor=scene.actors.find(item=>item.id===key.slice(14));
      if(actor)moveDraftActor(actor,n/100);
    } else {
      const cut=scene.shots.find(item=>item.id===cutId);
      if(!cut)return;
      if(key==='director-target'){
        const actor=scene.actors.find(item=>item.id===input.value);
        cut.target=actor.id;cut.name=(actor.name+' Reaction').slice(0,100);
      } else {
        const at=Math.round(n);
        if(scene.shots.some(item=>item!==cut&&Math.round(item.start*fps)===at)){
          drawPanel();throw new Error('A camera cut already starts on that frame.');
        }
        cut.start=at/fps;
        scene.shots.sort((a,b)=>a.start-b.start);
        directorFrame=at;
      }
    }
    stop();redraw();
  }

  async function directorAction(key) {
    if(directorBusy)return;
    if(key==='director-lom-casts'){
      await lomProject.flush(true);
      const {projects}=await lomSend({action:'list'});
      lomCastChoices=projects.filter(p=>p.kind==='Studio.Project');
      lomCastProject=lomProject.record?.id||lomCastChoices[0]?.id||'';
      drawPanel();return;
    }
    if(key==='director-lom-plan'){
      if(!caps.lomProcedures)throw Error('Update the native Studio worker.');
      directorBusy=true;drawPanel();
      try{
        await lomProject.flush(true);
        const record=lomProject.record,revision=projectRevision;
        const plan=await (await api('nevaeh',JSON.stringify({lom:{action:'planProduction',project:record.id,revision:record.revision,castProject:lomCastProject||record.id}}))).json();
        const scene=readProject(plan.document);
        await loadWorkspaceArt(scene);
        if(revision!==projectRevision)throw Error('The source changed during evaluation. Plan again.');
        stop();directorDraft={scene,lom:plan,revision,source:'lom',marks:[],production:true};directorFrame=0;
        status('Object production evaluated · review before creating the database project');
      }finally{directorBusy=false;redraw();}
      return;
    }
    if(key==='director-production'){
      const next=productionDraft(project,{sceneIndex:directorScene,seconds:productionSeconds,id});
      stop();directorDraft={...next,revision:projectRevision};directorFrame=0;
      redraw();status('Production draft ready for review');return;
    }
    if(key==='director-production-dialogue'){
      const source=project;
      const offscreen=line=>source.actors.some(actor=>actor.id===line.actor&&actor.voiceOnly);
      const lines=source.lines.filter(line=>{
        const take=activeTake(line);
        return !take||(!offscreen(line)&&(take.alignment!=='rhubarb'||!take.cues.length));
      });
      if(!lines.length){status('No dialogue needs an aligned or narrated take');return;}
      const jobs=dialoguePlan(source,lines,caps,checkDialogueSlots,stockVoice);
      const revision=projectRevision, prepared=new Map();
      directorBusy=true;publishIntelligenceActivity(true);drawPanel();
      try{
        for(const [index,{line,voice}] of jobs.entries()){
          status('Aligning production dialogue '+(index+1)+' of '+lines.length+'…');
          const response=await api('voice',JSON.stringify({text:line.text,voice}));
          const takes=await prepareDialogueTakes(await response.blob(),'LMMI system take',line.text,
            {strict:!offscreen(line),voiceOnly:offscreen(line),blockLimit:line.plannedDuration});
          if(project!==source||projectRevision!==revision||exporting||sequenceLoading)
            throw new Error('The scene changed while generating dialogue. Review its timeline before retrying.');
          prepared.set(line.id,{...line,takes:[...line.takes,...takes],active:takes[takes.length-1].id});
        }
        commitTimelineEdit({...source,lines:source.lines.map(line=>prepared.get(line.id)??line)});
        status('Production dialogue aligned');
      }finally{directorBusy=false;publishIntelligenceActivity();redraw();}
      return;
    }
    if(key==='director-discard'){
      directorDraft=null;directorFrame=0;
      stop();redraw();status('Draft discarded');return;
    }
    if(key==='director-save'&&directorDraft){
      const scene=readProject(directorDraft.scene);
      const blob=new Blob([JSON.stringify(scene)],{type:'application/json'});
      if(blob.size>documentBytes)throw new Error('The draft exceeds the 96 MB save limit.');
      if(await download(blob,cleanName(scene.title)+'-Draft.ltkstudio'))status('Draft copy saved');
      return;
    }
    if(key==='director-apply'&&directorDraft){
      if(directorDraft.revision!==projectRevision)throw new Error('The source scene changed. Draft again before applying.');
      if(directorDraft.lom){
        const d=directorDraft.lom;
        directorBusy=true;drawPanel();
        try{
          await lomProject.flush();
          if(lomProject.record.id!==d.project.id||lomProject.record.revision!==d.project.revision)throw Error('The source database revision changed. Plan again.');
          const result=await lomSend({action:'applyProgram',project:d.project.id,revision:d.project.revision,mode:'new',program:d.program,receipt:d.receipt});
          await openDatabase(result);switchTab('Camera');status('Nevaeh created the evaluated database production · editable motion and camera tracks');
        }finally{directorBusy=false;redraw();}
        return;
      }
      const reviewFrame=directorFrame, performanceLine=directorDraft.performanceLine;
      await showProject(readProject(directorDraft.scene),{
        preserveReferences:true,workspace:directorDraft.production?'Nevaeh':directorDraft.source==='product'?'3D':'Camera'
      });
      if(performanceLine){lineId=performanceLine;tab='Voice';drawPanel();}
      mark();seek(reviewFrame);status('Nevaeh draft applied to the scene');return;
    }
    if(key!=='director-build')return;
    const request=directorRequest.trim();
    if(!request)throw new Error('Enter a directing request.');
    const revision=projectRevision, original=project;
    const parsed=parseScreenplay(project.planning?.script ?? '');
    const source=parsed.scenes.length?(directorSource||'script'):'timeline';
    const base=source==='script'?blockScreenplayScene(project,parsed.scenes[Math.min(directorScene,parsed.scenes.length-1)],parsed.title,fps):project;
    const useModel=directorMode==='model';
    stop();directorBusy=true;drawPanel();
    try{
      status(useModel?'Interpreting with local Ollama…':'Drafting scene…');
      const plan=useModel?await api('nevaeh',JSON.stringify({request,scene:sceneContext(base)})).then(result=>result.json()):
        requestPlan(base,request);
      if(exporting||original!==project||projectRevision!==revision)throw new Error('The source scene changed. Draft again.');
      directorDraft={...buildDraft(base,plan),revision,source};
      directorFrame=0;
      status('Draft ready · scrub or adjust it before applying');
    }finally{directorBusy=false;redraw();}
  }

  let characterTools, humanWorkshop,motionWorkshop,effectsWorkshop;
  const roleFoundation=role=>/child|boy|girl|\b[6-9]\b|twelve|ten years|young boy|young girl/i.test(String(role?.speaker??'')+' '+String(role?.character?.age??''))?'child':matureRole(role)?'granny':/\b(man|father|uncle|male)\b/i.test(String(role?.character?.age??'')+' '+String(role?.speaker??''))?'man':'adult';
  const matureRole=role=>Boolean(role&&(role.speaker==='GRANNY'||/elder|elderly|senior/i.test(String(role.character?.age??''))));
  async function openAuthoredArtistry({actor=null,role=null,variant=false,template='granny'}={}){
    if(!caps.lom)throw Error('Local Lightek Object Engine is required.');
    if(exporting||sequenceLoading||directorBusy||preparingPortrait||document.querySelector('.artistry-workshop'))throw Error('Finish the current operation first.');
    const scene=project,revision=projectRevision,prior=actor?.chibiRig;
    const source=prior?.meta?.artistry?JSON.parse(JSON.stringify(prior.meta.artistry)):(await lomSend({action:'artistrySource',template})).source;
    if(role)source.name=roleTitle(role.speaker);else if(variant)source.name=(actor?.name??source.name)+' variant';
    stop();metalPreview?.hide();
    await openArtistryWorkshop({source,send:lomSend,download,setup:()=>api('character/chibirig',JSON.stringify({action:'setup'})),
      commit:async(name,result)=>{
        if(scene!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('The scene changed; reopen this artwork.');
        const r=validateChibiRig(result.rig);
        if(actor&&!variant){
          const boneNames=new Set(r.bones.map(b=>b.name)),tracks=t=>Object.fromEntries(Object.entries(t??{}).filter(([k])=>boneNames.has(k)));
          for(const [k,a] of Object.entries(prior.animations??{}))if(!r.animations[k]||prior.meta?.customMotions?.includes(k))r.animations[k]={...a,tracks:tracks(a.tracks)};
          if(prior.meta?.customMotions)r.meta.customMotions=prior.meta.customMotions.filter(k=>r.animations[k]);
          if(prior.manual)r.manual=tracks(prior.manual);
          if(prior.clips)r.clips=prior.clips.filter(c=>r.animations[c.name]);
          validateChibiRig(r);
          const replacement={...actor,name,art:result.art,chibiRig:r,layerMode:'depth',rig:{...actor.rig,height:result.height}};
          const next={...scene,actors:scene.actors.map(a=>a.id===actor.id?replacement:a)};
          readProject(next);await loadWorkspaceArt(next);
          if(scene!==project||revision!==projectRevision||exporting){await loadWorkspaceArt();throw Error('The scene changed during the local bake.');}
          stop();commitTimelineEdit(next);actorId=actor.id;tab='Rig';rig=false;redraw();status(name+' artwork updated in the scene');
        }else{
          const next={...createCharacter(id(),name,result.art),chibiRig:r,layerMode:'depth'};next.rig.height=result.height;
          productionRole=role?.speaker??null;await installCharacter(next);
          if(!project.actors.some(a=>a.id===next.id))throw Error('The character was not installed; the project changed.');
          switchTab('Rig');rig=false;chibiOpen=false;redraw();
        }
      }});
  }
  function openHumanComposer({role=null,actor=null,variant=false,template='adult',legacy=false}={}){
    if(actor?.chibiRig?.meta?.artistry||(!actor&&template==='granny'&&!legacy))return openAuthoredArtistry({actor,role,variant,template:'granny'}).catch(e=>status(e.message));
    if(exporting||sequenceLoading||directorBusy||preparingPortrait)throw Error('Finish the current operation before creating a character.');
    const source=project,revision=projectRevision,prior=actor?.chibiRig,recipe=prior?.meta?.characterComposition;
    const name=variant?(actor?.name??'Character')+' variant':actor?.name??(role?roleTitle(role.speaker):template==='granny'?'Granny':'New character');
    stop();metalPreview?.hide();
    humanWorkshop??=mountHumanWorkshop($('human-workshop'),{download,status});
    humanWorkshop.open({name,graph:recipe??newHumanGraph(template),template,editing:!!actor&&!variant,
      importTemplate:actor&&!variant?null:async file=>{
        const raw=await toData(file);
        return api('character/chibi-source',JSON.stringify({archive:raw.split(',',2)[1]})).then(r=>r.json());
      },
      rigTemplate:actor&&!variant?null:async(name,item)=>{
        if(source!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Project changed. Open the composer again.');
        const r=item?.data?.chibiRig;if(!r||!item?.data?.art||!item.lomSource)throw Error('Original Chibi rig is unavailable.');
        r.meta={...(r.meta??{}),templateSource:item.lomSource,templateId:item.id};
        productionRole=role?.speaker??null;await addChibi({rig:r,art:item.data.art},name);
      },
      rigStill:actor&&!variant?null:async(name,item,selections)=>{
        if(!item?.png_base64||!item?.still?.uuid)throw Error('Saved artwork is unavailable.');
        if(source!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Project changed. Open the composer again.');
        const result=await api('character/chibirig',JSON.stringify({art:'data:image/png;base64,'+item.png_base64,matte:'none'})).then(r=>r.json());
        if(source!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Project changed during image rigging.');
        result.rig.meta={...(result.rig.meta??{}),stillSource:{uuid:item.still.uuid,requestHash:item.still.request_hash},librarySelections:selections};
        productionRole=role?.speaker??null;await addChibi(result,name);
      },
      commit:async(name,result)=>{
        if(source!==project||revision!==projectRevision||exporting||sequenceLoading)
          throw Error('The project changed. Reopen the character composition.');
        const r=result.rig;
        if(actor&&!variant){
          if(recipe){
            // Keep pose keys, scene timing and user-created motions when the
            // underlying composition is regenerated. New geometry owns pivots.
            const bones=new Set(r.bones.map(b=>b.name));
            const tracks=t=>Object.fromEntries(Object.entries(t??{}).filter(([key])=>bones.has(key)));
            for(const [key,animation] of Object.entries(prior.animations)){
              if(!Object.prototype.hasOwnProperty.call(r.animations,key)||prior.meta?.customMotions?.includes(key))r.animations[key]={...animation,tracks:tracks(animation.tracks)};
            }
            if(prior.meta?.customMotions)r.meta.customMotions=prior.meta.customMotions.filter(k=>r.animations[k]);
            if(prior.manual)r.manual=tracks(prior.manual);
            r.clips=prior.clips.filter(c=>r.animations[c.name]).map(c=>({...c}));
          }
          validateChibiRig(r);
          const replacement={...actor,name,art:result.art,chibiRig:r,layerMode:'depth',rig:{...actor.rig,height:result.height}};
          delete replacement.illustrated;delete replacement.portraitTrace;delete replacement.lipMarks;delete replacement.layers;
          const next={...source,actors:source.actors.map(a=>a.id===actor.id?replacement:a)};
          readProject(next);await loadWorkspaceArt(next);
          if(project!==source||revision!==projectRevision||exporting){await loadWorkspaceArt();throw Error('Project changed during artwork compilation.');}
          stop();commitTimelineEdit(next);actorId=actor.id;tab='Rig';rig=false;redraw();
        }else{
          const next={...createCharacter(id(),name,result.art),chibiRig:r,layerMode:'depth'};
          next.rig.height=result.height;
          // The role is captured by the originating production action and is
          // applied only on successful commit, never by opening/cancelling.
          productionRole=role?.speaker??null;
          await installCharacter(next);
          if(project!==source||!project.actors.some(a=>a.id===next.id))throw Error('Character was not installed; the project changed.');
          switchTab('Rig');rig=false;chibiOpen=false;redraw();
        }
      }});
  }

  async function openMotionWorkshop(){
    const actor=selectedActor(),old=actor?.chibiRig;if(!old)throw Error('Select a rigged character first.');
    const source=project,revision=projectRevision,from=time();stop();metalPreview?.hide();
    motionWorkshop??=mountMotionWorkshop({download,status});
    await motionWorkshop.open({name:actor.name,rig:old,commit:async(doc,place)=>{
      if(source!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('The project changed; reopen the motion workshop.');
      const r=JSON.parse(JSON.stringify(old));if(Object.prototype.hasOwnProperty.call(r.animations,doc.name))delete r.animations[doc.name];
      const next=installMotion({...r,clips:r.clips.filter(c=>c.name!==doc.name)},doc);
      next.clips=old.clips.map(c=>({...c}));next.meta??={};
      next.meta.customMotions=[...new Set([...(next.meta.customMotions??[]),doc.name])];
      if(place){const duration=Math.min(doc.animation.duration,project.duration-from);if(duration<.01)throw Error('Place the playhead before the end.');next.clips.push({name:doc.name,start:from,duration,blend:{mode:'replace',weight:1,in:Math.min(.2,duration/2),out:Math.min(.2,duration/2)}});}
      validateChibiRig(next);const candidate={...source,actors:source.actors.map(a=>a.id===actor.id?{...a,chibiRig:next}:a)};
      readProject(candidate);stop();commitTimelineEdit(candidate);actorId=actor.id;chibiMotion=doc.name;chibiLength=doc.animation.duration;redraw();
    }});
  }
  function openEffectsWorkshop(editId=null){
    if(exporting||sequenceLoading||directorBusy||sequencing()||directing())throw Error('Open a single editable scene to create effects.');
    const source=project,revision=projectRevision,from=time();stop();metalPreview?.hide();
    const background=document.createElement('canvas');background.width=1280;background.height=720;
    stage(background,{...source,effects:(source.effects??[]).filter(e=>e.id!==editId)},from);
    effectsWorkshop??=mountEffectsWorkshop({download,status});
    effectsWorkshop.open({name:source.scene,start:from,id,effects:source.effects??[],background,editId,commit:async(effect,remove)=>{
      if(project!==source||revision!==projectRevision||exporting)throw Error('The scene changed; reopen the workshop.');
      const effects=(source.effects??[]).filter(e=>e.id!==effect.id);if(!remove){
        if(effect.start>=source.duration)throw Error('Effect starts outside the scene.');effects.push(effect);
      }
      const candidate={...source,effects};readProject(candidate);stop();commitTimelineEdit(candidate);redraw();
    }});
  }

  async function openCharacterTools(){
    stop();
    characterTools??=await import('./character-tools.mjs').then(({mountCharacterTools})=>mountCharacterTools(
      $('character-tools'),{api,toData,download,openSetup:()=>action('blender-setup'),getProject:()=>project,
        stage:async(name,buffer,source)=>{
          const rig=parseGLB(buffer);
          const character={...newObject3D('character',id(),name),rig,clip:-1,assetFormat:'GLB',performer:true,
            color:'#ffffff',width:1.72,height:1.72,depth:1.72};
          await loadStageTextures({objects:[character]});
          if(project!==source||exporting||sequenceLoading)
            throw new Error('Open the original project to add the character.');
          addObject3D(character);
          switchTab('3D');
          status(name+' · ready to pose');
        }}));
    characterTools.open();
  }

  let heldPropIndex=0;
  let chibiOpen=false,chibiMode='new',chibiBusy=false,chibiBone='head',chibiMotion='wave',chibiLength=2,chibiClip=0,chibiMatte='none';
  function chibiPanel(heading,actor){
    const r=actor?.chibiRig;
    const style=chibiMode==='new'?kaiTemplate.style:r?.meta?.style??kaiTemplate.style;
    const title=chibiMode==='edit'&&actor?actor.name:chibiMode==='derive'&&actor?actor.name+' variant':productionRole?roleTitle(productionRole):'Kai';
    const colorField=(label,key)=>'<label>'+label+'<input type="color" name="'+key+'" value="'+escapeHTML(style[key])+'"></label>';
    const author=(chibiOpen&&r?.meta?.style)?'<form id="chibi-author-form" class="creator-product">'+
      '<label>Character name<input name="name" value="'+escapeHTML(title)+'" required maxlength="55"></label>'+
      colorField('Skin tone','skin')+colorField('Hair color','hair')+colorField('Eye color','eyes')+colorField('Top color','coat')+colorField('Trouser color','pants')+
      '<label>Hair style<select name="hairStyle">'+[['curls','Curls'],['short','Short'],['waves','Waves']].map(([value,name])=>option(value,name,style.hairStyle)).join('')+'</select></label>'+
      '<label>Outfit<select name="outfit">'+[['jacket','Jacket'],['shirt','Shirt']].map(([value,name])=>option(value,name,style.outfit)).join('')+'</select></label>'+
      '<button type="submit" class="accent" '+(chibiBusy?'disabled':'')+'>'+(chibiMode==='edit'?'Apply appearance':'Create and rig character')+'</button></form>':'';
    const intro=heading('Character Creator',
      button('Create character','data-action="character-modular-new" class="accent"')+
      (r?.meta?.illustratedBaseline||r?.meta?.neutralVisiblePlates?button('Create variant from approved layers','data-action="character-illustrated-variant"'):
       r?.meta?.glamRecipe?.components?button('Edit prior procedural recipe','data-action="character-modular-variant"'):
       r?.meta?.glamRecipe?button('Edit prior glamour recipe','data-action="character-glam-variant"'):
       r?.meta?.characterComposition?button('Edit existing composition','data-action="character-human-edit"'):
       r?.meta?.artistry?button('Edit existing artwork','data-action="character-artistry-edit"'):
       r?.meta?.style?button('Edit existing appearance','data-action="character-chibi-edit"'):'')+author+
      button('Use saved character','data-action="character-library-reuse"')+
      button('Import & rig finished illustration','data-action="character-chibi-trace"')+
      button('Photo reference / approved illustration','data-action="character-photo-chibi"')+
      button('Import layered rig','data-action="character-chibi-import"')+
      '<p>Assemble approved illustration-derived parts. The original likeness remains unchanged unless you explicitly edit a component.</p>');
    if(!r)return intro;
    const bone=r.bones.find(b=>b.name===chibiBone)??r.bones[0];chibiBone=bone.name;
    if(!Object.prototype.hasOwnProperty.call(r.animations,chibiMotion))chibiMotion=Object.keys(r.animations)[0];
    const ts=r.manual?.[bone.name],t=time(),rotate=sampleTrack(ts?.rotate,t,[0])[0],xy=sampleTrack(ts?.translate,t,[0,0]),sc=sampleTrack(ts?.scale,t,[1,1]);
    const part=r.parts.find(p=>p.bone===bone.name);
    chibiClip=Math.min(chibiClip,Math.max(0,r.clips.length-1));
    heldPropIndex=Math.min(heldPropIndex,Math.max(0,(actor.heldProps??[]).length-1));const hp=actor.heldProps?.[heldPropIndex];
    const handProps=heading('Rig-attached props',button('Add hand prop','data-action="character-held-add"')+(hp?select('Prop clip','held-prop-select',(actor.heldProps??[]).map((v,i)=>[i,heldPropKinds[v.kind]+' · '+v.start.toFixed(1)+'s']),heldPropIndex)+select('Artwork','held-prop-kind',Object.entries(heldPropKinds),hp.kind)+select('Attach to bone','held-prop-bone',r.bones.map(b=>[b.name,b.name]),hp.bone)+field('Start (s)','held-prop-start',hp.start,0,project.duration,.05)+field('Duration (s)','held-prop-duration',hp.duration,.01,60,.05)+field('Size','held-prop-scale',hp.scale,.005,.2,.005)+field('Local X','held-prop-x',hp.x,-.3,.3,.005)+field('Local Y','held-prop-y',hp.y,-.3,.3,.005)+field('Rotation','held-prop-rotate',hp.rotate,-360,360,1)+button('Remove prop clip','data-action="character-held-remove"'):'<p>Add a prop and it will follow its attached bone in the rendered scene.</p>'));
    return intro+handProps+heading('Layer and bone editor',select('Bone','chibi-bone',r.bones.map(b=>[b.name,b.name.replaceAll('_',' ')]),bone.name)+
      '<label class="inline"><input type="checkbox" data-field="rig" '+(rig?'checked':'')+'> Show skeleton</label>'+
      field('Pivot X (%)','chibi-pivot-x',bone.pivot[0]/r.canvas.w*100,0,100,.1)+
      field('Pivot Y (%)','chibi-pivot-y',bone.pivot[1]/r.canvas.h*100,0,100,.1)+
      (part?field('Layer depth','chibi-layer-depth',part.depth,0,1,.01)+field('Draw order','chibi-layer-z',part.z,-100,100,1)+field('Layer X (px)','chibi-layer-x',part.x,-r.canvas.w,r.canvas.w,1)+field('Layer Y (px)','chibi-layer-y',part.y,-r.canvas.h,r.canvas.h,1)+field('Layer width (px)','chibi-layer-w',part.w,1,r.canvas.w,1)+field('Layer height (px)','chibi-layer-h',part.h,1,r.canvas.h,1):'')+
      select('Layer mode','chibi-layer-mode',[['flat','2D flat'],['depth','2.5D parallax']],actor.layerMode??'flat')+
      '<p>Changes to pose controls create a key at the current playhead.</p>'+
      field('Rotation (°)','chibi-rotate',rotate,-180,180,1)+field('Move X (px)','chibi-x',xy[0],-400,400,1)+field('Move Y (px)','chibi-y',xy[1],-400,400,1)+
      field('Scale X','chibi-sx',sc[0],.05,3,.01)+field('Scale Y','chibi-sy',sc[1],.05,3,.01)+
      button('Clear selected bone pose keys','data-action="character-chibi-clear-keys"'))+
      heading('Animation library',button('Open motion workshop','data-action="character-motion-workshop" class="accent"')+select('Animation','chibi-motion',Object.keys(r.animations).map(k=>[k,motionLabels[k]??k[0].toUpperCase()+k.slice(1)]),chibiMotion)+
      field('Clip length (seconds)','chibi-length',chibiLength,.05,60,.05)+
      button('Place animation at playhead','data-action="character-chibi-add-motion"')+
      button('Export selected motion','data-action="character-chibi-export-motion"')+
      '<label>Import reusable motion<input type="file" data-field="chibi-import-motion" accept=".ltkmotion,application/json"></label>'+
      '<label>New motion name<input id="chibi-motion-name" maxlength="48" placeholder="my-motion"></label><label><input id="chibi-motion-loop" type="checkbox"> Loop captured motion</label>'+
      button('Capture manual keys from playhead range','data-action="character-chibi-capture-motion"')+
      (r.clips.length?select('Timeline animation clip','chibi-clip',r.clips.map((c,i)=>[i,c.name+' · '+c.start.toFixed(2)+'s – '+(c.start+c.duration).toFixed(2)+'s']),chibiClip)+
        field('Selected clip start (s)','chibi-clip-start',r.clips[chibiClip].start,0,Math.max(.01,project.duration-.01),.05)+field('Selected clip length (s)','chibi-clip-length',r.clips[chibiClip].duration,.01,600,.05)+select('Blend mode','chibi-blend-mode',[['add','Additive'],['replace','Override']],r.clips[chibiClip].blend?.mode??'add')+
        field('Blend weight','chibi-blend-weight',r.clips[chibiClip].blend?.weight??1,0,1,.05)+field('Ease in (s)','chibi-blend-in',r.clips[chibiClip].blend?.in??0,0,60,.05)+field('Ease out (s)','chibi-blend-out',r.clips[chibiClip].blend?.out??0,0,60,.05)+button('Seek to clip','data-action="character-chibi-seek"')+button('Remove selected clip','data-action="character-chibi-remove-motion"'):'')+
      button('Play scene','data-action="character-chibi-play"')+button('Save reusable character','data-action="character-save"'));
  }
  async function addChibi(result,name){
    validateChibiRig(result.rig);
    const next={...createCharacter(id(),name,result.art),chibiRig:result.rig,layerMode:'depth'};
    await installCharacter(next);switchTab('Rig');chibiOpen=false;drawPanel();
  }
  function characterPanel(heading,actor) {
    const custom=actor?.art.startsWith('data:')&&!actor.illustrated&&!actor.chibiRig;
    const fabrication=fabricationOpen?'<form id="fabrication-form" class="creator-product">'+
      '<label>Fabricated character name<input name="characterName" type="text" maxlength="55" required></label>'+
      '<label>Shell color<input name="shell" type="color" value="#79a7a0"></label>'+
      '<label>Jacket color<input name="coat" type="color" value="#586c89"></label>'+
      '<label>Shell profile<select name="design" aria-label="Shell profile"><option value="rounded">Rounded</option><option value="angular">Angular</option></select></label>'+
      '<label>Accessory<select name="accessory" aria-label="Accessory"><option value="receiver">Signal receiver</option><option value="utility">Utility pocket</option></select></label>'+
      '<button type="submit" class="accent">Build character</button></form>':'';
    const actions='<div class="actions">'+button('Import character','data-action="character-import"')+
      button('Save character','data-action="character-save"')+'</div>'+fabrication;
    const portrait=custom?'<div class="group">'+field('Mouth center X (%)','mouth-x',Number((actor.mouth[0]*100).toFixed(2)),0,100,.1)+
      field('Mouth center Y (%)','mouth-y',Number((actor.mouth[1]*100).toFixed(2)),0,100,.1)+
      field('Mouth width (%)','mouth-width',Number(((actor.mouthWidth ?? .17)*100).toFixed(2)),3,35,.1)+'</div>'+
      '<div class="actions">'+button('Prepare current portrait','data-action="character-prepare"')+
        (window.webkit?.messageHandlers?.portraitFit?button('Fit mouth with Vision','data-action="character-fit"'):'')+'</div>':'';
    if(!actor)return chibiPanel(heading,actor)+heading('Other character tools',actions.replace(button('Save character','data-action="character-save"'),''));
    return chibiPanel(heading,actor)+heading('Character creator',actions+(actor.illustrated?'<p>Illustrated cast member — stage movement only; facial and garment rig not authored.</p>':'')+textField('Character name','character-name',actor.name,100)+characterTypeField(actor,'character-type')+
      select('Stock voice','character-voice',[['warm','Warm'],['deep','Deep']],actor.voice ?? (actor.id==='nevaeh'?'warm':'deep'))+portrait);
  }

  async function preparePortrait(art,actor) {
    if(preparingPortrait)throw new Error('Finish the open portrait first.');
    preparingPortrait=true;
    stop();metalPreview?.hide();
    try{return await portraitPrep.open(art,actor);}
    finally{preparingPortrait=false;renderFrame();}
  }

  async function importPortrait(art,source,revision) {
    status('Tracing the face…');
    const traced=await autotracePortrait(art,api);
    if(exporting||source!==project||revision!==projectRevision)return null;
    if(traced)return traced;
    if(hasCutout(await loadPortrait(art)))return {art};
    const manual=await preparePortrait(art);
    if(!manual&&source===project&&revision===projectRevision)status('Portrait import canceled');
    return manual;
  }

  function openCastMark(actors) {
    if(!actors.length)return .5;
    const x=actors.map(actor=>actor.x).sort((a,b)=>a-b);
    const marks=[.82,.18,.5];
    for(let i=1;i<x.length;i++)marks.push(clamp((x[i-1]+x[i])/2,.18,.82));
    const clearance=mark=>Math.min(...x.map(value=>Math.abs(mark-value)));
    return marks.reduce((best,mark)=>clearance(mark)>clearance(best)+1e-8?mark:best);
  }

  async function replaceCharacterPortrait(actor,next,source,revision) {
    const actors=source.actors.map(item=>item===actor?{...actor,...next,portraitTrace:next.portraitTrace,lipMarks:undefined}:item);
    readProject({...source,actors});
    await loadWorkspaceArt({...source,actors});
    if(exporting||project!==source||projectRevision!==revision){
      await loadWorkspaceArt();
      return;
    }
    Object.assign(actor,next);
    if(!next.portraitTrace)delete actor.portraitTrace;
    delete actor.lipMarks;
    rig=true;mark();redraw();
    status(next.portraitTrace?'Portrait replaced with a traced facial rig':'Portrait updated');
  }

  async function installCharacter(next,workspace='Rig') {
    const current=project, revision=projectRevision;
    next.x=openCastMark(visibleCast());
    const role=productionRole;
    const candidate={...current,actors:[...current.actors,next],
      ...(role?{planning:{...(current.planning??emptyPlanning()),casting:{...(current.planning?.casting??{}),[role]:next.id}}}:{})};
    readProject(candidate);
    await loadWorkspaceArt(candidate);
    if(exporting||project!==current||revision!==projectRevision){await loadWorkspaceArt();return;}
    if(resetActive){
      stop();commitTimelineEdit(candidate);
    }else{
      current.actors.push(next);
      if(role)current.planning=candidate.planning;
      productionRole=null;
      tab=workspace;rig=true;stop();mark();
    }
    actorId=next.id;redraw();$('panel').scrollTop=0;status(next.name+(next.portraitTrace?' added with a traced facial rig':' added to the cast'));
  }

  async function libraryBrowser(){
    const dialog=$('studio-resource-library'), form=$('studio-resource-form');
    const results=$('studio-resource-results'), query=$('studio-resource-query');
    const request=async body=>(await api('library',JSON.stringify(body))).json();
    const opener=document.activeElement;
    const close=()=>{
      dialog.hidden=true;
      opener?.focus();
    };
    $('studio-resource-close').onclick=close;
    dialog.onkeydown=event=>{
      if(event.key==='Escape'){
        event.preventDefault();
        close();
      }
    };
    let searchRevision=0;
    async function search(){
      const revision=++searchRevision;
      results.textContent='Searching saved resources…';
      try{
        const {stills,resources}=await request({action:'search',query:query.value});
        if(dialog.hidden||revision!==searchRevision)return;
        results.replaceChildren();
        for(const item of [...stills,...resources]){
          const row=document.createElement('article'), title=document.createElement('strong');
          const button=document.createElement('button');
          const name=item.name||'Saved still';
          title.textContent=name;
          button.type='button';
          button.textContent=item.kind?'Inspect':'Use as portrait';
          button.addEventListener('click',async()=>{
            button.disabled=true;
            const source=project, revision=projectRevision;
            try{
              const asset=await request({action:'get',id:item.id,include_image:!item.kind});
              if(dialog.hidden||!row.isConnected)return;
              if(item.kind){
                const details=document.createElement('pre');
                details.textContent=JSON.stringify(asset.resource.data,null,2);
                details.style.maxHeight='16rem';
                details.style.overflow='auto';
                row.querySelector('pre')?.remove();
                row.append(details);
                return;
              }
              if(exporting||source!==project||revision!==projectRevision)return;
              close();
              const art='data:image/png;base64,'+asset.png_base64;
              const prepared=await importPortrait(art,source,revision);
              if(prepared&&!exporting&&source===project&&revision===projectRevision){
                await installCharacter({...createCharacter(id(),name.slice(0,100),prepared.art),...prepared});
              }
            }catch(error){report(error);}
            finally{button.disabled=false;}
          });
          row.append(title,' ',button);
          results.append(row);
        }
        if(!results.childElementCount)results.textContent='No saved resources matched.';
      }catch(error){
        if(!dialog.hidden&&revision===searchRevision)results.textContent=error.message;
      }
    }
    form.onsubmit=event=>{event.preventDefault();search();};
    dialog.hidden=false;
    query.focus();
    await search();
  }

  async function characterAction(key) {
    if(key==='character-wardrobe-studio'){
      const current=project,revision=projectRevision,selected=selectedObject3D();
      const check=()=>{if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed. Reopen Wardrobe Studio.');};
      openWardrobeWorkshop({selected,library:async body=>(await api('library',JSON.stringify(body))).json(),
        install:async object=>{check();const next={...object,id:id()};await loadStageTextures({objects:[next]});check();addObject3D(next);switchTab('3D');},
        applySelected:async object=>{check();const stage=project.stage3d;project.stage3d=validateStage3D({...stage,objects:stage.objects.map(o=>o.id===object.id?object:o)},project.duration);stop();mark();redraw();switchTab('3D');}});
      return;
    }

    if(key==='character-cinematic'){
      const current=project,revision=projectRevision,root=document.createElement('dialog');root.className='modular-character';root.setAttribute('aria-label','Cinematic character');
      root.innerHTML='<header><h2>Cinematic character</h2><button data-close>Close</button></header><label>Character name<input data-name maxlength="55" value="New cinematic character"></label><details data-local open></details><p data-status role="status"></p>';
      document.body.append(root);root.showModal();let busy=false,closed=false;
      const q=s=>root.querySelector(s),report=t=>q('[data-status]').textContent=t;
      const check=()=>{if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed. Reopen Character Creator.');};
      const close=()=>{closed=true;root.close();root.remove();};q('[data-close]').onclick=()=>{if(!busy)close();};root.oncancel=e=>{e.preventDefault();if(!busy)close();};
      const run=async f=>{if(busy||closed)return;busy=true;try{await f();}catch(e){report(e.message??String(e));}finally{busy=false;}};
      const client={localImage:async request=>(await api('lii/generate',JSON.stringify(request))).json(),correctPortrait:async request=>(await api('lii/correct',JSON.stringify(request))).json(),cinematicPack:async request=>(await api('lii/cinematic',JSON.stringify(request))).json(),cinematicMatte:async request=>(await api('lii/matte',JSON.stringify(request))).json()};
      mountLocalImages(q('[data-local]'),{studio:client,photo:()=>null,direction:()=> 'one polished full-body stylized adult Black Caribbean character, arms separated from body, hands and shoes visible, expressive eyes, dimensional skin, fine hair, detailed wardrobe, plain contrasting studio background',run,status:report,defaultProvider:'dreamshaper8-fp16',build:art=>{check();const name=q('[data-name]').value.trim()||'New cinematic character';close();openTraceWorkshop({initialArt:art,initialName:name,install:async(result,n)=>{check();await addChibi(result,n);}});}});
      return;
    }
    if(key==='character-modular-new'||key==='character-illustrated-variant'){
      const current=project,revision=projectRevision,actor=key==='character-illustrated-variant'?selectedActor():null;
      openIllustratedPartsWorkshop({request:async body=>(await api('library/illustrated-parts',JSON.stringify(body))).json(),
        initialActor:actor,openWardrobe:()=>characterAction('character-wardrobe-studio'),openCinematic:()=>characterAction('character-cinematic'),
        install:async(result,name)=>{
          if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed. Reopen the character creator.');
          await addChibi(result,name);
        }});
      return;
    }
    if(key==='character-modular-variant'||key==='character-legacy-procedural'){
      const current=project,revision=projectRevision,actor=key==='character-modular-variant'?selectedActor():null;
      const libraryRequest=async body=>(await api('library',JSON.stringify(body))).json();
      const kinds={body:'anatomy',face:'component',hair:'hairstyle',clothes:'wardrobe',shoes:'component'};
      openModularCharacterWorkshop({initial:actor?.chibiRig?.meta?.glamRecipe??null,
        install:async(result,name)=>{
          if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed. Reopen the character creator.');
          await addChibi(result,name);
        },library:async request=>{
          if(request.action==='save')return libraryRequest({action:'put',kind:kinds[request.asset.kind],name:request.name.trim().slice(0,160)||'Character component',data:request.asset});
          const {resources}=await libraryRequest({action:'search',kind:kinds[request.kind],query:'lightek.character-component'});
          const docs=await Promise.all(resources.map(async item=>(await libraryRequest({action:'get',id:item.id})).resource));
          return docs.filter(item=>item?.data?.format==='lightek.character-component'&&item.data.kind===request.kind).map(item=>({name:item.name,asset:item.data}));
        }});
      return;
    }
    if(key==='character-library-reuse'){await localBrowser.assets();return;}
    if(key==='character-motion-workshop'){await openMotionWorkshop();return;}
    if(key.startsWith('character-artistry-')){
      const editing=key==='character-artistry-edit'||key==='character-artistry-variant',actor=editing?selectedActor():null;
      await openAuthoredArtistry({actor,variant:key==='character-artistry-variant',template:key==='character-artistry-loft'?'loft':key==='character-artistry-blank'?'blank':'granny'});return;
    }
    if(key.startsWith('character-human-')){
      if(key==='character-human-edit'||key==='character-human-variant'){
        const actor=selectedActor();if(!actor?.chibiRig?.meta?.characterComposition)throw Error('Select a painted human composition.');
        openHumanComposer({actor,variant:key==='character-human-variant'});
      }else openHumanComposer({template:key==='character-human-elder'?'granny':key==='character-human-man'?'man':key==='character-human-child'?'child':'adult'});
      return;
    }
    if(key==='character-chibi-play'){await play();return;}
    if(['character-chibi-author','character-chibi-kai','character-chibi-edit','character-chibi-derive'].includes(key)){
      if(['character-chibi-edit','character-chibi-derive'].includes(key)&&selectedActor()?.chibiRig?.meta?.style){
        chibiMode=key==='character-chibi-edit'?'edit':'derive';chibiOpen=true;drawPanel();return;
      }
      return characterAction('character-modular-new');
    }
    if(key==='character-chibi-image'){$('chibi-image-file').click();return;}
    if(key==='character-photo-chibi'){
      const current=project,revision=projectRevision;
      openPhotoChibiWorkshop({install:async(result,name)=>{
        if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed during creation. Reopen the workshop.');
        await addChibi(result,name);
      },openArtwork:()=>characterAction('character-chibi-trace'),openTemplate:()=>openPhotoTemplateWorkshop({
        nativeIntake:(photo,guide)=>lomSend({action:'filmPhotoTemplateIntake',photo,guide}),
        library:request=>lomSend({action:'photoTemplateLibrary',...request}),
        install:async(result,name)=>{if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed. Reopen the workshop.');await addChibi(result,name);},
        installVolume:async(study)=>{const object={...study.stage3d.objects[0],id:id()};await loadStageTextures({objects:[object]});if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed. Reopen the workshop.');addObject3D(object);switchTab('3D');status('Editable photo-template 3D study. Render and review with a native film provider.');}
      })});return;
    }
    if(key==='character-glam-new'||key==='character-glam-variant'){
      const current=project,revision=projectRevision,actor=key==='character-glam-variant'?selectedActor():null;
      openGlamWorkshop({initial:actor?.chibiRig?.meta?.glamRecipe??null,install:async(result,name)=>{
        if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed during painting. Reopen the workshop.');
        await addChibi(result,name);
      },installVolume:async(result,name)=>{
        const {glamourCompiledVolumeProject}=await import('./glam-volume.mjs');
        const study=await glamourCompiledVolumeProject(result,id(),name);
        const object=study.stage3d.objects[0];
        await loadStageTextures({objects:[object]});
        if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed during volume construction. Reopen the workshop.');
        addObject3D(object);switchTab('3D');
        status(name+' · editable 3D study; hidden surfaces inferred. Artistic approval pending.');
      }});return;
    }
    if(key==='character-chibi-trace'){
      const current=project,revision=projectRevision;openTraceWorkshop({install:async(result,name)=>{
        if(current!==project||revision!==projectRevision||exporting||sequenceLoading)throw Error('Workspace changed during tracing. Reopen the workshop.');
        await addChibi(result,name);
      }});return;
    }
    if(key==='character-chibi-import'){$('chibi-rig-folder').click();return;}
    if(key==='character-chibi-setup'){
      if(chibiBusy)return;chibiBusy=true;status('Installing local image rigging dependencies…');
      try{await api('character/chibirig',JSON.stringify({action:'setup'}));status('Local image rigging is ready.');}
      finally{chibiBusy=false;}return;
    }
    if(key==='character-held-add'||key==='character-held-remove'){
      const a=selectedActor();if(!a?.chibiRig)throw Error('Select an articulated character.');
      const props=(a.heldProps??[]).map(p=>({...p}));
      if(key==='character-held-add'){const start=time(),bone=a.chibiRig.bones.find(b=>b.name==='hand_l')?.name??a.chibiRig.bones[0].name;props.push({id:id(),kind:'shell',bone,start,duration:Math.min(2,Math.max(.01,project.duration-start)),x:0,y:.01,scale:.05,rotate:0});heldPropIndex=props.length-1;}else props.splice(heldPropIndex,1);
      const candidate={...project,actors:project.actors.map(v=>v.id===a.id?{...a,heldProps:props}:v)};readProject(candidate);stop();commitTimelineEdit(candidate);redraw();return;
    }
    if(key.startsWith('character-chibi-')){
      const a=selectedActor(),r=a?.chibiRig;if(!r)throw Error('Choose a rigged character.');
      if(key==='character-chibi-seek'){jump(r.clips[chibiClip].start);redraw();return;}
      if(key==='character-chibi-export-motion'){await download(new Blob([JSON.stringify(motionFile(r,chibiMotion))],{type:'application/json'}),chibiMotion+'.ltkmotion');return;}
      if(key==='character-chibi-capture-motion'){const name=$('chibi-motion-name').value.trim(),doc=captureMotion(r,name,time(),Math.min(chibiLength,project.duration-time()),$('chibi-motion-loop').checked);a.chibiRig=installMotion(r,doc);chibiMotion=name;stop();mark();redraw();return;}
      const next=JSON.parse(JSON.stringify(r));
      if(key==='character-chibi-clear-keys')delete next.manual?.[chibiBone];
      else if(key==='character-chibi-add-motion'){
        const start=Math.round(time()*fps)/fps,duration=Math.min(chibiLength,project.duration-start);
        if(duration<.01)throw Error('Move the playhead before the end of the scene.');
        next.clips.push({name:chibiMotion,start,duration,blend:{mode:'replace',weight:1,in:Math.min(.2,duration/2),out:Math.min(.2,duration/2)}});chibiClip=next.clips.length-1;
      }else if(key==='character-chibi-remove-motion')next.clips.splice(chibiClip,1);
      validateChibiRig(next);a.chibiRig=next;stop();mark();redraw();return;
    }

    if(key==='character-fabricate'){
      fabricationOpen=!fabricationOpen;drawPanel();
      if(fabricationOpen)$('fabrication-form').elements.characterName.focus();
      return;
    }
    if(key==='character-library'){await libraryBrowser();return;}
    if(key==='character-gatekeeper'){
      const next={...createCharacter(id(),'Gatekeeper','assets/gatekeeper.png'),illustrated:true};
      await installCharacter(next);return;
    }
    if(key==='character-new'){artworkImport=false;$('character-portrait-file').click();return;}
    if(key==='character-import'){$('character-file').click();return;}
    const actor=selectedActor();
    if(!actor)throw new Error('Add a character to the cast first.');
    if(key==='character-save'){
      const blob=new Blob([JSON.stringify(characterFile(actor))],{type:'application/json'});
      if(blob.size>documentBytes)throw new Error('The character exceeds the 96 MB save limit.');
      if(await download(blob,cleanName(actor.name)+'.ltkactor'))status('Character saved');
      return;
    }
    if(actor.illustrated)throw new Error('Illustrated cast members preserve their original face and artwork; use a separate rigged character for facial animation.');
    if(key==='character-mark'){
      const source=project, revision=projectRevision;
      const guide=await preparePortrait(actor.art,{...actor,markOnly:true});
      if(guide&&source===project&&revision===projectRevision){
        Object.assign(actor,guide);rig=true;stop();mark();redraw();status('Four lip landmarks saved');
      }
      return;
    }
    if(!actor.art.startsWith('data:'))throw new Error('Import a portrait before preparing it.');
    const art=actor.art, current=project, revision=projectRevision;
    if(key==='character-prepare'){
      const prepared=await preparePortrait(art,actor);
      if(prepared&&current===project&&revision===projectRevision)await replaceCharacterPortrait(actor,prepared,current,revision);
      return;
    }
    status('Finding the mouth with Apple Vision…');
    const fitted=await fitPortrait(art);
    if(!exporting&&current===project&&revision===projectRevision&&actor.art===art){
      Object.assign(actor,fitted);delete actor.lipMarks;rig=true;mark();redraw();status('Mouth fitted · adjust the guide in Rig');
    }
  }

  function artworkPanel(heading) {
    const actor=selectedActor(), layer=actor?.layers?.[artworkRole];
    const roots=heading('Artwork Canvas','<div class="actions">'+
      button('Import character base','data-action="artwork-root"')+
      button('Mark portrait','data-action="character-mark" '+(!actor?'disabled':''))+'</div>'+
      select('Illustrated base','artwork-base',[['nevaeh','Nevaeh'],['havic','Havic']],artworkBase)+
      '<div class="actions">'+button('Add illustrated character','data-action="artwork-illustrated"')+'</div>');
    if(!actor)return roots;
    return roots+heading('Cutout performance','<div class="actions">'+
      button('Import cutout motion','data-action="artwork-motion-import"')+
      button('Try sample wave','data-action="artwork-motion-sample"')+
      (caps.poseCapture?button('Track local video with Vision','data-action="artwork-motion-video"'):'')+'</div>')+
      heading('Layered character',
      select('Actor','actor',visibleCast().map(item=>[item.id,item.name]),actor.id)+
      select('Layer mode','artwork-mode',[['flat','2D · flat'],['depth','2.5D · parallax']],actor.layerMode??'flat')+
      select('Artwork layer','artwork-role',Object.entries(artworkRoles).map(([role,name])=>[
        role,actor.layers?.[role]?name+' · Added':name]),artworkRole)+
      '<div class="actions">'+button(layer?'Replace layer PNG':'Import layer PNG','data-action="artwork-layer"')+
      (layer?button(actor.modelGuide?.schema==='character-wish-rig/1'?'Hide layer':'Remove layer','data-action="artwork-remove"')+
        button(layer.mask?'Replace wardrobe mask':'Import wardrobe mask','data-action="artwork-mask"')+
        (layer.mask?button('Clear wardrobe mask','data-action="artwork-unmask"'):'')+
        (layer.joint?button('Key limb at playhead','data-action="artwork-key"')+button('Clear limb keys','data-action="artwork-unkey"'):
          button('Bind cutout layer','data-action="artwork-bind"')):'')+'</div>'+
      (layer?'<div class="group">'+field('Layer X (%)','artwork-x',layer.x*100,-50,50,1)+
        field('Layer Y (%)','artwork-y',layer.y*100,-50,50,1)+
        field('Layer opacity (%)','artwork-opacity',layer.opacity*100,0,100,1)+
        (actor.modelGuide?.schema==='character-wish-rig/1'?field('Layer scale X (%)','artwork-scaleX',(layer.scaleX??1)*100,5,400,1)+field('Layer scale Y (%)','artwork-scaleY',(layer.scaleY??1)*100,5,400,1):'')+
        (actor.layerMode==='depth'?field('Layer depth','artwork-depth',layer.depth,-100,100,1):'')+
        (layer.joint?field('Joint pivot X (%)','artwork-pivotX',layer.joint.pivot[0]*100,0,100,.5)+
          field('Joint pivot Y (%)','artwork-pivotY',layer.joint.pivot[1]*100,0,100,.5)+
          field('Limb rotation (°)','artwork-rotation',layer.joint.rotation,-180,180,1):'')+'</div>':''));
  }

  function artworkField(key,value,n) {
    if(key==='artwork-role'){artworkRole=value;drawPanel();return;}
    if(key==='artwork-base'){artworkBase=value;return;}
    const actor=selectedActor();
    if(!actor)return;
    if(key==='artwork-mode')actor.layerMode=value;
    else {
      const field=key.slice(8);
      const layer=actor.layers?.[artworkRole];
      if(!layer)return;
      if(field==='pivotX'||field==='pivotY')layer.joint.pivot[field==='pivotX'?0:1]=n/100;
      else if(field==='rotation')layer.joint.rotation=n;
      else layer[field]=field==='depth'?n:n/100;
    }
    stop();mark();redraw();
  }

  function placeCutoutMotion(actor,document,at){
    const layers=applyCutoutMotion(actor.layers??{},document,at,project.duration);
    readProject({...project,actors:project.actors.map(item=>item===actor?{...actor,layers}:item)});
    actor.layers=layers;stop();mark();redraw();status('Cutout performance placed at playhead');
  }

  async function artworkAction(key) {
    if(key==='artwork-motion-import'||key==='artwork-motion-video'){
      $(key==='artwork-motion-video'?'pose-video-file':'cutout-motion-file').click();return;
    }
    if(key==='artwork-motion-sample'){
      const actor=selectedActor(), current=project,at=time();
      if(!actor)throw new Error('Select a layered character.');
      const payload=await fetch('./assets/performance/practice.json').then(response=>{
        if(!response.ok)throw new Error('The practice motion is unavailable.');
        return response.json();
      });
      if(current===project&&project.actors.includes(actor))placeCutoutMotion(actor,captureCutout(payload),at);
      return;
    }
    if(key==='artwork-root'){
      artworkImport=true;
      $('character-portrait-file').click();
    }else if(key==='artwork-illustrated'){
      const base=sample().actors.find(actor=>actor.id===artworkBase);
      await installCharacter({...base,id:id(),name:base.name+' Illustrated',layerMode:'flat'},'Artwork');
    }else if(key==='artwork-layer'){
      if(!selectedActor())throw new Error('Add a character before importing layers.');
      $('artwork-layer-file').click();
    }else if(['artwork-mask','artwork-unmask','artwork-bind','artwork-key','artwork-unkey'].includes(key)){
      const layer=selectedActor()?.layers?.[artworkRole];
      if(!layer)return;
      if(key==='artwork-mask'){$('artwork-mask-file').click();return;}
      if(key==='artwork-unmask')delete layer.mask;
      if(key==='artwork-bind')layer.joint={pivot:cutoutPivot(artworkRole).slice(),rotation:0};
      if(key==='artwork-unkey')delete layer.joint.keys;
      if(key==='artwork-key'){
        const stamp=time(),keys=(layer.joint.keys??[]).filter(item=>item.time!==stamp);
        if(keys.length>=180)throw new Error('This limb already has 180 keys.');
        layer.joint.keys=[...keys,{time:stamp,rotation:layer.joint.rotation}].sort((a,b)=>a.time-b.time);
      }
      stop();mark();redraw();
    }else if(key==='artwork-remove'){
      const actor=selectedActor();
      if(!actor?.layers?.[artworkRole])return;
      if(actor.modelGuide?.schema==='character-wish-rig/1')actor.layers[artworkRole].opacity=0;
      else delete actor.layers[artworkRole];
      stop();mark();redraw();
    }
  }

  function stageUI(heading){
    const picker=(label,key,value)=>`<label>${label}<input type="color" data-field="${key}" value="${value}"></label>`;
    const check=(label,key,on)=>`<label class="inline"><input type="checkbox" data-field="${key}" ${on?'checked':''}> ${label}</label>`;
    return {heading,picker,check,escapeHTML,button,select,field,textField,duration:project.duration};
  }
  const inspectedMaterials=new WeakMap();

  function importedMaterialPanel(object,{heading,picker,select,field}){
    if(!object.assetFormat||!object.rig?.materials.length)return '';
    const index=inspectedMaterials.get(object)??0, material=object.rig.materials[index];
    const color='#'+material.base.slice(0,3).map(value=>Math.round(clamp(value,0,1)*255).toString(16).padStart(2,'0')).join('');
    return heading('Imported material',select('Material slot','3d-material-select',
      object.rig.materials.map((slot,i)=>[i,slot.name||'Material '+(i+1)]),index)+
      '<div class="group">'+picker('Material base color','3d-material-color',color)+
      field('Material roughness','3d-material-roughness',material.roughness,0,1,.01)+
      field('Material metalness','3d-material-metallic',material.metallic,0,1,.01)+'</div>');
  }

  function assetProperties(object){
    if(!object.assetFormat)return '';
    const rig=object.rig;
    if(!rig&&!object.geometry)return '';
    const triangles=rig?rig.parts.reduce((sum,p)=>sum+p.indices.length/3,0):object.geometry.length/9;
    const detail=rig?` · ${rig.materials.length} materials · ${rig.clips.length} animation clips`:'';
    return `<p>${object.assetFormat} · ${triangles.toLocaleString()} triangles${detail}</p>`;
  }

  function cameraDetailInspector(heading,object){
    const settings=object.cameraDetail??defaultModelCameraDetail(object.topology);
    if(!settings)return '';
    const entries=object.topology.configurations.entries.map(({name})=>[name,name]);
    const labels={wide:'Wide configuration',medium:'Medium configuration',close:'Close configuration',extreme:'Extreme close configuration'};
    const automatic=settings.mode==='camera';
    return heading('Camera detail',
      select('Detail selection','3d-detail-mode',[['manual','Manual'],['camera','Automatic by camera size']],settings.mode)+
      (automatic?cameraDetailBands.map(key=>select(labels[key],'3d-detail-'+key,entries,settings[key])).join('')+
        select('Keep high detail','3d-detail-pin',[
          ['none','Follow camera'],['object','Whole object'],...(object.topology.construction?[['region','Region from extreme close configuration']]:[])
        ],settings.pin):
        select('Manual configuration','3d-detail-manual',[['','Authored configuration'],...entries],settings.manual))+
      '<output data-camera-detail-status>Authored configuration</output>');
  }

  let selectedFilmSetObject=null;
  function filmSetInspector(heading){
    const scene=project.filmScene;if(!scene?.stageBinding||!scene.filmObjects?.length)return '';
    const o=scene.filmObjects.find(x=>x.id===selectedFilmSetObject)??scene.filmObjects[0];
    return heading('Set geometry',select('Set piece','film-set-select',scene.filmObjects.map(x=>[x.id,x.name]),o.id)+
      select('Set material','film-set-material',scene.filmMaterials.map(x=>[x.id,x.name]),o.material)+
      ['X','Y','Z'].map((axis,i)=>field('Position '+axis+' (m)','film-set-pos-'+i,o.position[i],-100,100,.01)).join('')+
      ['Width','Height','Depth'].map((axis,i)=>field(axis+' (m)','film-set-size-'+i,o.size[i],.005,100,.01)).join(''));
  }
  function stage3DPanel(heading) {
    const stage=project.stage3d, object=selectedObject3D();
    const characterDesignControls=caps.lom?'<div class="group" data-character-design><label>Age<select data-character-age><option value="0.18">Adult</option><option value="0.6">Mature</option><option value="1" selected>Elderly</option></select></label><label>Face shape<select data-character-face><option value="rounded">Soft rounded</option><option value="angular">Angular</option><option value="balanced">Balanced</option></select></label><label>Hair<select data-character-hair><option value="coils">Natural coils</option><option value="wrap">Wrapped textile</option></select></label><label>Complexion<select data-character-complexion><option value="warm">Warm brown</option><option value="deep">Deep brown</option></select></label><label>Wardrobe<select data-character-wardrobe><option value="indigo">Indigo botanical</option><option value="terracotta">Terracotta botanical</option></select></label></div>':'';
    const actions='<div class="actions">'+button(using3D()?'Switch to 2.5D stage':'Activate 3D stage','data-action="3d-toggle"')+
      (stage?button('Add box','data-action="3d-box"')+button('Add sphere','data-action="3d-sphere"')+
        button('Add cylinder','data-action="3d-cylinder"')+button('Add 3D sign','data-action="3d-sign"'):'')+
      (caps.nativeUSDZ?button('Import USDZ asset','data-action="3d-usdz"'):'')+
      button('Import OBJ mesh','data-action="3d-import"')+
      button('Import rigged GLB','data-action="3d-character"')+button('Wardrobe Studio','data-action="3d-wardrobe"')+
      button('Import photo relief','data-action="3d-relief"')+
      button('New modeling mesh','data-action="mesh-new"')+button('New parametric Head','data-action="head-new"')+button('New parametric Nose','data-action="nose-new"')+button('Create rig mesh','data-action="rigedit-create"')+'</div>';
    const ui=stageUI(heading), {picker}=ui;
    return heading('3D stage',actions+characterDesignControls+(caps.lom?button('Build anatomical character','data-action="film-human"'):'')+(stage?'<div class="group">'+picker('Floor color','3d-stage-floor',stage.floor)+
      picker('Backdrop color','3d-stage-sky',stage.sky)+field('Key light (%)','3d-stage-light',stage.light,0,100,1)+'</div>':''))+
      (object?heading('Selected object',assetProperties(object)+
        (object.topology?button(object.topology.head?'Edit Head':object.topology.nose?'Edit Nose':'Edit mesh topology','data-action="mesh-edit"'):'')+
        (object.topology&&!object.topology.head?button('Duplicate model','data-action="mesh-duplicate"'):'')+
        (object.topology?.head?button('Duplicate Head','data-action="head-duplicate"'):'')+
        (object.topology?.head||object.topology?.nose?button('Duplicate as Mesh','data-action="head-bake"'):'')+
        select('3D object','3d-select',stage.objects.map(item=>[item.id,item.name]),object.id)+
        textField('Object name','3d-object-name',object.name,100)+
        (object.kind==='character'?characterTypeField(object,'3d-object-characterType'):'')+
        heading('Objects in camera','<ul data-camera-hierarchy></ul><small>Frustum check · distance to bounds center</small>')+
        (stage.objects.some(hasEyeRig)?heading('Third Eye','<small>Scene geometry and motion · independent of eyelids</small>'+thirdEyeControls(object)+'<div data-third-eye></div>'):'')+
        cameraDetailInspector(heading,object)+
        (object.kind==='sign'?textField('Sign lettering','3d-object-lettering',object.lettering,100):'')+
        '<div class="group">'+field('Object X (m)','3d-object-x',object.x,-12,12,.05)+
        field('Object elevation (m)','3d-object-y',object.y,object.drop?0:-6,12,.05)+
        field('Object Z (m)','3d-object-z',object.z,-12,12,.05)+
        field('Object yaw (°)','3d-object-rotation',object.rotation,-180,180,1)+
        field('Object width (m)','3d-object-width',object.width,.05,12,.05)+
        field('Object height (m)','3d-object-height',object.height,.05,12,.05)+
        field('Object depth (m)','3d-object-depth',object.depth,.05,12,.05)+'</div>'+
        (object.assetFormat&&object.rig?.materials.length?importedMaterialPanel(object,ui):
        heading('Material','<div class="group">'+picker('Base color','3d-object-color',object.color)+
          field('Roughness','3d-object-roughness',object.roughness,0,1,.01)+
          field('Emission','3d-object-emission',object.emission??0,0,4,.01)+
          field('Metalness','3d-object-metallic',object.metallic,0,1,.01)+'</div>'))+
        heading('Motion', (object.drop?'<div class="group">'+
          field('Drop start (s)','3d-drop-start',object.drop.start,0,project.duration-1/fps,1/fps)+
          field('Drop gravity (m/s²)','3d-drop-gravity',object.drop.gravity,.1,30,.1)+'</div>':'')+
          '<div class="actions">'+button('Drop at playhead','data-action="3d-drop"')+
          (object.drop?button('Remove drop','data-action="3d-undrop"'):'')+'</div>')+
        '<div class="actions">'+button('Aim camera at object','data-action="3d-aim"')+
        button('Remove object','data-action="3d-remove"')+'</div>')+extendedObjectControls(ui,object,stage)+
        (object.rig?.parts[0]?.morphs?.[0]?.name===reliefMorph?heading('Photo fit and depth',
          field('Relief depth','3d-relief-depth',object.morphWeights?.[reliefMorph]??0,0,1,.02)+
          button('Import grayscale depth map','data-action="3d-relief-depthfile"')):'')+rigInspector(ui,object,rigState(object)):'')+
        (stage?extendedStageControls(ui,stage,selectedShot()):'')+
      (stage&&caps.lom?heading('Cinematic output',textField('Production title','scene-project-title',project.title,100)+field('Scene length (seconds)','scene-length',project.duration,1,60,1/fps)+button('Create sunrise veranda set','data-action="film-veranda"')+button('Portrait lighting and camera','data-action="film-portrait"')+button('Render current shot locally','data-action="film-render"')+
        button('Render review frame','data-action="film-still"')+button('Render motion draft','data-action="film-draft"')+
        (object?.rig?.clips?.length>1?button('Blend to next animation','data-action="film-blend"'):'')+
        (object?.rig?.parts.some(p=>p.morphs?.length)?button('Key current facial expression','data-action="film-expression"')+button('Concern','data-action="film-emotion-concern"')+button('Relief','data-action="film-emotion-relief"')+button('Gentle smile','data-action="film-emotion-smile"'):'')+
        (object?.rig?button('Plant feet and bake body contacts','data-action="film-contact"')+button('Simulate selected garment surface','data-action="film-cloth"')+
          (object.filmCloth?button('Remove cloth simulation','data-action="film-uncloth"'):''):'')+
        button('Set atmospheric haze','data-action="film-haze"')+button('Choose local render engine','data-action="film-engine"'))+filmSetInspector(heading):'');
  }

  const rigStates=new WeakMap();
  function rigState(object){
    if(!rigStates.has(object))rigStates.set(object,rigEditorState());
    return rigStates.get(object);
  }

  function editRig(edit){
    const object=selectedObject3D();
    if(!object?.rig)throw new Error('Select a rigged mesh first.');
    const state=rigState(object), draft=JSON.parse(JSON.stringify(object)), {rig}=draft;
    const part=rig.parts[Math.min(state.part,rig.parts.length-1)], vertex=Math.min(state.vertex,part.points.length-1);
    const skin=rig.skins[part.skin], joint=skin?.joints.includes(state.joint)?state.joint:skin?.joints[0];
    const result=edit({draft,rig,part,skin,joint,vertex,state});
    syncJoinedSurface(rig,object.rig,Math.min(state.part,rig.parts.length-1));
    const world=project.stage3d;
    validateStage3D({...world,objects:world.objects.map(entry=>entry===object?draft:entry)},project.duration);
    Object.assign(object,draft);
    if(!draft.ik)delete object.ik;
    stop();mark();redraw();
    return result;
  }

  function rigField(key,input,n){
    const object=selectedObject3D(), state=rigState(object), prop=key.slice(8);
    if(['face','boneName','clipName','morphName','mapping'].includes(prop)){state[prop]=input.value;return;}
    if(['part','vertex','joint','slot','morph','root','tip'].includes(prop)){
      const value=Math.round(n);state[prop]=value;
      if(prop==='part'){state.vertex=0;state.morph=0;}
      if((prop==='root'||prop==='tip')&&object.ik?.length)editRig(({draft})=>{draft.ik[0][prop]=value;});
      else drawPanel();
      return;
    }
    if(/^gaze-[RL]-[xy]$/.test(prop)){const [,side,axis]=prop.split('-');editRig(({draft})=>setGazeAxis(draft,side,axis,n));return;}
    if(/^bone[0-2]$/.test(prop)){state.bone[Number(prop.slice(-1))]=n;return;}
    editRig(({draft,part,vertex})=>{
      const axis=Number(prop.slice(-1)), morph=part.morphs?.[state.morph];
      if(/^point[0-2]$/.test(prop)){part.points[vertex][axis]=n;part.normals=null;}
      if(/^delta[0-2]$/.test(prop)&&morph)morph.deltas[vertex][axis]=n;
      if(prop==='morphWeight'&&morph)(draft.morphWeights??={})[morph.name]=n;
      if(prop==='weightJoint')part.joints[vertex][state.slot]=n;
      if(prop==='weight')setVertexWeight(part,vertex,state.slot,n);
      if(/^target[0-2]$/.test(prop))draft.ik[0].target[axis]=n;
      if(prop==='influence')draft.ik[0].influence=n;
    });
  }

  async function rigAction(key){
    const object=selectedObject3D();
    if(key==='rigedit-create'){
      addObject3D({...newObject3D('character',id(),'Editable mesh'),rig:createMeshRig(),clip:-1,performer:true});
      return;
    }
    if(key==='rigedit-convert'){
      const draft={...object,kind:'character',rig:meshRig(object.geometry),clip:-1};
      delete draft.geometry;
      const world=project.stage3d;
      project.stage3d=validateStage3D({...world,objects:world.objects.map(entry=>entry===object?draft:entry)},project.duration);
      stop();mark();redraw();return;
    }
    if(key==='rigedit-import'){$('rig-motion-file').click();return;}
    if(key==='rigedit-export'){
      const motion=exportMotion(object.rig,object.rig.clips[object.clip]);
      await download(new Blob([JSON.stringify(motion)],{type:'application/json'}),cleanName(motion.name)+'.ltkrigmotion');
      return;
    }
    editRig(({draft,rig,part,skin,joint,vertex,state})=>{
      if(key==='rigedit-vertex'){
        if(part.points.length>=40_000)throw new Error('This mesh already has 40,000 points.');
        part.points.push(part.points[vertex].slice());part.normals=null;
        if(part.uv)part.uv.push(part.uv[vertex].slice());
        if(part.joints){part.joints.push(part.joints[vertex].slice());part.weights.push(part.weights[vertex].slice());}
        for(const morph of part.morphs??[])morph.deltas.push(morph.deltas[vertex].slice());
        state.vertex=part.points.length-1;
      }else if(key==='rigedit-face'){
        const ids=state.face.trim().split(/[\s,]+/).map(Number);
        if(ids.length!==3||new Set(ids).size!==3||ids.some(i=>!Number.isInteger(i)||i<0||i>=part.points.length))
          throw new Error('Enter three different vertex indices in the surface.');
        part.indices.push(...ids);part.normals=null;
      }else if(key==='rigedit-unface'){
        if(part.indices.length<6)throw new Error('Keep at least one triangle in the surface.');
        part.indices.splice(-3);part.normals=null;
      }else if(key==='rigedit-bone'){
        appendJoint(rig,part.skin,joint,state.boneName.trim(),state.bone);state.joint=rig.nodes.length-1;
        state.root=skin.joints[0];state.tip=state.joint;
      }else if(key==='rigedit-weights')autoWeights(rig,part);
      else if(key==='rigedit-morph'){
        const name=state.morphName.trim();
        if(!name||part.morphs?.some(target=>target.name===name))throw new Error('Enter a unique name for this morph.');
        (part.morphs??=[]).push({name,deltas:part.points.map(()=>[0,0,0])});
        state.morph=part.morphs.length-1;
      }else if(key==='rigedit-ik'){
        if(draft.ik?.length)throw new Error('Clear the current chain before adding a new one.');
        if(state.root===state.tip)throw new Error('Choose separate root and end joints.');
        const pose=solveRigPose(rig,draft.clip,time(),draft.pose,draft.jointRolls,[],draft.jointYaws);
        draft.ik=[{root:state.root,tip:state.tip,target:pose[state.tip].slice(12,15),influence:1}];
      }else if(key==='rigedit-unik')delete draft.ik;
      else if(key==='rigedit-clip'){
        const name=state.clipName.trim();
        if(!name||rig.clips.length>=24)throw new Error('Enter a name and keep up to 24 clips.');
        rig.clips.push({name,channels:[]});draft.clip=rig.clips.length-1;draft.clipStart=time();
      }else if(key==='rigedit-key'){
        const at=Math.max(0,time()-(draft.clipStart??0))*(draft.clipRate??1);
        const rotation=jointRotation(draft.jointYaws?.[joint]??0,draft.jointRolls?.[joint]??0);
        keyJoint(rig.clips[draft.clip],joint,'rotation',at,rotation);
        if(draft.jointRolls)delete draft.jointRolls[joint];
        if(draft.jointYaws)delete draft.jointYaws[joint];
        if(draft.pose?.joint===joint)draft.pose.turn=0;
      }
    });
  }

  function thirdEyeControls(object){
    if(!hasEyeRig(object))return '';
    const config=object.thirdEye??newThirdEyeSettings();
    const expanded=$('panel').querySelector('[data-scan-settings]')?.open;
    return '<details data-scan-settings '+(expanded?'open':'')+'><summary>Scanning lenses</summary>'+
      `<label class="inline"><input type="checkbox" data-field="3d-scan-respond" ${config.respond?'checked':''}> Respond to detected changes</label>`+
      Object.entries(scanLensNames).map(([kind,label])=>{
        const lens=config.lenses[kind],key='3d-scan-'+kind+'-';
        const open=$('panel').querySelector('[data-scan-controls="'+kind+'"]')?.open;
        return '<details data-scan-controls="'+kind+'" '+(open?'open':'')+'><summary>'+label+'</summary>'+
          `<label class="inline"><input type="checkbox" data-field="${key}enabled" ${lens.enabled?'checked':''}> Enabled</label>`+
          '<div class="group">'+Object.entries(scanFields).map(([name,[title,min,max,step]])=>
            field(title,key+name,lens[name],min,max,step)).join('')+'</div></details>';
      }).join('')+'</details>';
  }

  function changeScanProperty(object,lens,property,input,value){
    if(!hasEyeRig(object))return;
    const prior=object.thirdEye??newThirdEyeSettings();
    const next={...prior};
    if(lens==='respond')next.respond=input.checked;
    else if(prior.lenses[lens])next.lenses={...prior.lenses,[lens]:{...prior.lenses[lens],
      [property]:property==='enabled'?input.checked:value}};
    validateThirdEyeSettings(next);
    object.thirdEye=next;
  }

  function eyeControls(mount,objects){
    const parent=objects.find(object=>object.id===mount.object),state=parent?.eyeState??newEyeState();
    const mode=eyeViewMode(parent,mount);
    const layout=[...(hasEyeRig(parent)?[]:[['','Mounted camera']]),['left','Left eye'],['right','Right eye'],['binocular','Binocular']];
    return select('Eye view','3d-camera-eyeView',layout,mode)+(mode?
      '<fieldset><legend>Shared gaze</legend><div class="group">'+
      field('Gaze pitch (°)','3d-eye-gazePitch',state.gaze[0],-45,45,1)+
      field('Gaze yaw (°)','3d-eye-gazeYaw',state.gaze[1],-45,45,1)+
      field('Convergence distance (m)','3d-eye-convergence',state.convergence,.2,80,.05)+'</div>'+
      '<div class="actions">'+button('Blink left','data-action="3d-eye-blink-left"')+
      button('Blink right','data-action="3d-eye-blink-right"')+
      button('Blink both','data-action="3d-eye-blink-both"')+
      button('Clear blink cues','data-action="3d-eye-blink-clear"')+'</div></fieldset>'+
      eyeSides.map(side=>{
        const label=side==='left'?'Left eye':'Right eye',eye=state[side];
        const key='3d-eye-'+side;
        const expanded=$('panel').querySelector('[data-eye-controls="'+side+'"]')?.open;
        return '<details class="group" data-eye-controls="'+side+'" '+(expanded?'open':'')+'><summary>'+label+'</summary>'+
          `<label class="inline"><input type="checkbox" data-field="${key}Visible" ${eye.visible?'checked':''}> Visible</label>`+
          field('Lid opening (%)',key+'Lid',eye.lid*100,0,100,1)+
          field('Horizontal field of view (°)',key+'Fov',eye.fov,20,105,1)+
          field('Focus distance (m)',key+'Focus',eye.focus,.2,80,.05)+
          ['X','Y','Z'].map((axis,i)=>field('Offset '+axis+' (m)',key+axis,eye.position[i],-2,2,.001)).join('')+
          ['Pitch','Yaw','Roll'].map((axis,i)=>field(axis+' offset (°)',key+axis,eye.rotation[i],-65,65,1)).join('')+
          '<output>'+eye.blinks.length+' blink cues</output></details>';
      }).join(''):'');
  }

  function eyeParent(){
    const mount=selectedShot().camera3d?.attachment;
    return mount?.enabled?project.stage3d?.objects.find(object=>object.id===mount.object):null;
  }

  function changeEyeProperty(property,input,n){
    const parent=eyeParent();
    if(!parent)throw new Error('Attach the camera before editing eye settings.');
    const state=parent.eyeState??newEyeState();
    const next={...state};
    if(property==='gazePitch'||property==='gazeYaw'){
      next.gaze=state.gaze.map((value,i)=>i===(property==='gazePitch'?0:1)?n:value);
    }else if(property==='convergence')next.convergence=n;
    else{
      const match=/^(left|right)(Visible|Lid|Fov|Focus|X|Y|Z|Pitch|Yaw|Roll)$/.exec(property);
      if(!match)return;
      const [,side,control]=match,eye=next[side]={...state[side]};
      const position=['X','Y','Z'].indexOf(control),rotation=['Pitch','Yaw','Roll'].indexOf(control);
      if(position>=0)eye.position=eye.position.map((value,i)=>i===position?n:value);
      else if(rotation>=0)eye.rotation=eye.rotation.map((value,i)=>i===rotation?n:value);
      else eye[control.toLowerCase()]=control==='Visible'?input.checked:control==='Lid'?n/100:n;
    }
    validateEyeState(next,project.duration);
    parent.eyeState=next;
  }

  function camera3DPanel(shot) {
    const camera=shot.camera3d??defaultCamera3D;
    const kit=lensKits[camera.lensKit];
    const mount=camera.attachment,attached=!!mount?.enabled,objects=project.stage3d?.objects??[];
    const modes=[['production','Production camera'],...(objects.length?[['attached','Object-relative camera']]:[])];
    const control=attached?
      select('Camera parent','3d-camera-mountParent',objects.map(object=>[object.id,object.name]),mount.object)+
      '<div class="group">'+['X','Y','Z'].map((axis,i)=>field('Local '+axis+' (m)','3d-camera-mount'+axis,
        mount.position[i],-12,12,.01)).join('')+
      ['Pitch','Yaw','Roll'].map((axis,i)=>field('Local '+axis+' (°)','3d-camera-mount'+axis,
        mount.rotation[i],-180,180,1)).join('')+'</div>':
      '<div class="group">'+field('Camera azimuth (°)','3d-camera-azimuth',camera.azimuth,-180,180,1)+
      field('Camera elevation (°)','3d-camera-elevation',camera.elevation,-15,85,1)+
      field('Camera distance (m)','3d-camera-distance',camera.distance,1,30,.1)+
      field('Aim X (m)','3d-camera-targetX',camera.targetX,-12,12,.1)+
      field('Aim height (m)','3d-camera-targetY',camera.targetY,0,12,.1)+
      field('Aim Z (m)','3d-camera-targetZ',camera.targetZ,-12,12,.1)+'</div>';
    return select('Camera viewpoint','3d-camera-viewpoint',modes,attached?'attached':'production')+control+
      (attached?eyeControls(mount,objects):'')+
      '<output data-camera-fov></output>'+
      `<label class="inline"><input type="checkbox" data-field="3d-camera-zoom" ${camera.zoomTo!==undefined?'checked':''}> Animate focal length</label>`+
      (camera.zoomTo!==undefined?field('End focal length (mm)','3d-camera-zoomTo',camera.zoomTo,kit?.[5]??8,kit?.[6]??800,.1):'')+
      (attached?'':gripControls({field,select},camera,project.stage3d?.objects));
  }

  function stage3DField(key,input,n) {
    if(key==='3d-select'){object3DId=input.value;drawPanel();renderFrame();return;}
    const [,kind,property,detail]=key.split('-');
    const stage=project.stage3d, object=selectedObject3D();
    if(key==='3d-object-characterType'){if(input.value)object.characterType=input.value;else delete object.characterType;}
    else if(kind==='hair'){
      if(property==='select'){
        if(!object.rig?.hairDynamics?.locks.some(l=>l.mid===n))throw new Error('Choose a groom lock.');
        if(object.pose)object.jointRolls??={[object.pose.joint]:object.pose.turn};
        object.pose={joint:n,turn:object.jointRolls?.[n]??0};drawPanel();renderFrame();return;
      }
      object.rig=editHairLock(object.rig,Number(detail),property,n);
    }
    else if(kind==='scan'){changeScanProperty(object,property,detail,input,n);}
    else if(kind==='eye'){changeEyeProperty(property,input,n);}
    else if(kind==='detail'){
      const prior=object.cameraDetail??defaultModelCameraDetail(object.topology);
      if(!prior)return;
      const selected={...prior,[property]:input.value};
      try{validateModelCameraDetail({...object,cameraDetail:selected});}
      catch(error){drawPanel();throw error;}
      object.cameraDetail=selected;
    }else if(kind==='material'){
      if(property==='select'){inspectedMaterials.set(object,n);drawPanel();return;}
      const index=inspectedMaterials.get(object)??0, material=object?.rig?.materials[index];
      if(!material)return;
      if(property==='color')material.base=[1,3,5].map(i=>parseInt(input.value.slice(i,i+2),16)/255).concat(material.base[3]);
      else material[property]=n;
    }else if(kind==='constraint'){
      if(!object.motion)return;
      if(property==='anchor'){
        if(!input.value)delete object.motion.constraint;
        else{
          const anchor=stage.objects.find(item=>item.id===input.value);
          object.motion.constraint={kind:'tether',anchor:anchor.id,
            length:clamp(Math.hypot(object.x-anchor.x,object.y-anchor.y,object.z-anchor.z),.05,30)};
        }
      }else if(object.motion.constraint)object.motion.constraint[property]=property==='kind'?input.value:n;
    }else if(kind==='relief'){(object.morphWeights??={})[reliefMorph]=n;}
    else if(kind==='shading'){
      object.materialStyles??={};
      if(input.value==='default')delete object.materialStyles[property];
      else object.materialStyles[property]=input.value;
    }else if(kind==='camera'){
      const shot=selectedShot(), camera=shot.camera3d??={...defaultCamera3D};
      if(property==='viewpoint'){
        if(input.value==='attached'){
          const parent=stage?.objects.find(object=>object.id===camera.attachment?.object)??selectedObject3D();
          if(!parent)throw new Error('Add an object to attach the camera.');
          camera.attachment=camera.attachment?{...camera.attachment,enabled:true}:defaultCameraAttachment(parent);
        }else if(camera.attachment)camera.attachment={...camera.attachment,enabled:false};
      }else if(property==='mountParent'){
        const parent=stage?.objects.find(object=>object.id===input.value);
        if(!parent)throw new Error('Choose an object in this scene.');
        camera.attachment={...defaultCameraAttachment(parent),eyeView:camera.attachment?.eyeView};
        if(camera.attachment.eyeView&&!parent.eyeState)parent.eyeState=newEyeState();
      }else if(property==='eyeView'&&camera.attachment){
        if(eyeModes.includes(input.value)){
          const parent=eyeParent();
          if(!parent)throw new Error('Choose a camera parent.');
          parent.eyeState??=newEyeState();
          camera.attachment.eyeView=input.value;
        }else delete camera.attachment.eyeView;
      }else if(property.startsWith('mount')&&camera.attachment){
        const axis=property.slice(5);
        const position=['X','Y','Z'].indexOf(axis),rotation=['Pitch','Yaw','Roll'].indexOf(axis);
        const mount=camera.attachment;
        if(position>=0)mount.position=mount.position.map((v,i)=>i===position?n:v);
        if(rotation>=0)mount.rotation=mount.rotation.map((v,i)=>i===rotation?n:v);
      }else if(property==='zoom'){
        if(input.checked)camera.zoomTo=shot.focal;
        else delete camera.zoomTo;
      }else if(property==='lensKit'){
        const kit=lensKits[input.value];
        if(kit){
          const [,focal,aperture,squeeze,blades,min,max]=kit;
          Object.assign(shot,{focal,squeeze});
          Object.assign(camera,{lensKit:input.value,aperture,blades});
          if(camera.zoomTo!==undefined)camera.zoomTo=clamp(camera.zoomTo,min??8,max??600);
        }else delete camera.lensKit;
      }else camera[property]=['grip','focusObject'].includes(property)?input.value:n;
    }else{
      const target={
        stage,object,drop:object?.drop,motion:object?.motion,
        type:()=>object.typography??={...typeDefaults},
        atmosphere:()=>stage.atmosphere??={...atmosphereDefaults},
        storm:()=>stage.storm??={...stormDefaults},
        precip:()=>stage.precipitation??={...precipitationDefaults},
        power:()=>object.power??={kind:'none',color:'#7ddcff',start:time(),duration:1.5},
        pose:()=>object.pose??={joint:object.rig.skins[0].joints[0],turn:0}
      }[kind];
      const receiver=typeof target==='function'?target():target;
      if(!receiver)return;
      const string=['name','lettering','color','floor','sky','backdrop','gobo','axisFirst','axisSecond','colliderShape','shading','ink','font','align','kind','hairPreview','hairFinal'].includes(property);
      const value=input.type==='checkbox'?input.checked:string?input.value.trim():n;
      if(['name','lettering'].includes(property)&&!value){drawPanel();throw new Error('Enter a value.');}
      if(kind==='pose'){
        object.jointRolls??={[receiver.joint]:receiver.turn};
        if(property==='joint'){receiver.joint=value;receiver.turn=object.jointRolls[value]??0;}
        else if(property==='yaw'){(object.jointYaws??={})[receiver.joint]=value;}
        else{receiver.turn=value;object.jointRolls[receiver.joint]=value;}
      }else receiver[property]=value;
    }
    stop();mark();redraw();
  }

  function addObject3D(object) {
    const current=project.stage3d??blankStage3D();
    if(current.objects.length>=objectLimit3D)throw new Error('This scene already has 24 3D objects.');
    object.x=([0,-1.5,1.5,-3,3])[current.objects.length%5];
    object.z=-Math.floor(current.objects.length/5)*1.5;
    project.stage3d=validateStage3D({...current,objects:[...current.objects,object]},project.duration);
    project.use3D=true;
    object3DId=object.id;
    stop();mark();redraw();
  }

  let materialTarget;
  const dailyImage=document.createElement('canvas');
  async function dailiesFrame(sheet,source,at){
    const image=dailyImage;
    const width=sheet.width/3, height=width*9/16;
    image.width=Math.ceil(width);image.height=Math.ceil(height);
    const c=sheet.getContext('2d');
    c.save();c.scale(sheet.width/1440,sheet.height/620);
    c.fillStyle='#171821';c.fillRect(0,0,1440,620);
    c.font='600 17px system-ui';c.fillStyle='#f6e7da';
    for(const [i,[label,,,,focal]] of dailyAngles.entries()){
      const scene={...source,timelineEdited:false,shots:[dailyShot(source,at,i)]};
      await prepareSceneDetail(scene,at);
      stage(image,scene,at);
      const x=i%3*480,y=Math.floor(i/3)*310;
      c.drawImage(image,x,y,480,270);
      c.fillText(label+' · '+focal+' mm · '+format(at),x+12,y+294);
    }
    c.restore();
  }

  function dailyShot(source,at,index){
    const current=cameraView(source,at).shot, world=source.stage3d;
    const cast=world.objects.filter(o=>o.performer??!!o.rig);
    const pair=[world.objects.find(o=>o.id===world.axisFirst)??cast[0],world.objects.find(o=>o.id===world.axisSecond)??cast[1]];
    const mark=object=>{
      const [x,y,z]=motionPosition(world,object,at);
      return [x,y+object.height*.8,z];
    };
    const a=pair[0]?mark(pair[0]):null,b=pair[1]?mark(pair[1]):null;
    const group=a&&b?a.map((v,i)=>(v+b[i])*.5):a??b;
    const heading=a&&b?Math.atan2(b[2]-a[2],a[0]-b[0])*180/Math.PI:0;
    const spread=a&&b?Math.hypot(a[0]-b[0],a[2]-b[2]):0;
    const [,azimuth,elevation,distance,focal]=dailyAngles[index];
    const target=index===1?a??group:index===2?b??group:group;
    return {...current,focal,start:0,move:undefined,camera3d:{...(current.camera3d??defaultCamera3D),
      ...(target?{targetX:target[0],targetY:target[1],targetZ:target[2]}:{}),
      azimuth:(azimuth+heading+540)%360-180,elevation,roll:0,distance:Math.max(distance,index===1||index===2?0:spread+3),
      grip:'orbit',zoomTo:undefined,attachment:undefined}};
  }

  async function exportDailies(){
    stop();
    const sheet=document.createElement('canvas');
    sheet.width=1440;sheet.height=620;
    await dailiesFrame(sheet,project,time());
    const file=await new Promise((resolve,reject)=>sheet.toBlob(blob=>blob?resolve(blob):reject(new Error('Dailies encoding failed.')),'image/png'));
    await download(file,cleanName()+'-Six-Angle-Dailies.png');
  }
  function stage3DAction(key) {
    if(key==='3d-wardrobe')return characterAction('character-wardrobe-studio');
    if(key.startsWith('3d-eye-blink-')){
      const parent=eyeParent();
      if(!parent)throw new Error('Attach the camera before adding a blink.');
      const state=parent.eyeState??newEyeState(),next={...state},action=key.slice('3d-eye-blink-'.length);
      for(const side of eyeSides){
        if(action==='clear')next[side]={...state[side],blinks:[]};
        else if(action==='both'||action===side){
          const start=time(),blinks=state[side].blinks.filter(cue=>cue.start!==start);
          next[side]={...state[side],blinks:[...blinks,{start,duration:.32}].sort((a,b)=>a.start-b.start)};
        }
      }
      validateEyeState(next,project.duration);
      parent.eyeState=next;
    }else if(key==='3d-toggle'){
      project.use3D=!using3D();
      if(project.use3D)project.stage3d??=blankStage3D();
    }else if(key==='3d-import'){$('obj-file').click();return;}
    else if(key==='3d-character'){$('glb-file').click();return;}
    else if(key==='3d-usdz'){
      if(!caps.nativeUSDZ)throw new Error('Open Lightek Studio on a Mac to import USDZ.');
      $('usdz-file').click();return;
    }
    else if(key==='3d-gobo-file'){$('gobo-file').click();return;}
    else if(key==='3d-relief'||key==='3d-relief-depthfile'){$(key==='3d-relief'?'relief-photo-file':'relief-depth-file').click();return;}
    else if(key==='3d-dailies')return exportDailies();
    else if(key==='3d-joints-clear'){delete selectedObject3D().pose;delete selectedObject3D().jointRolls;delete selectedObject3D().jointYaws;}
    else if(key.startsWith('3d-map-')){
      materialTarget={project,object:selectedObject3D(),map:key.slice(7)};
      $('material-file').click();return;
    }else if(key.startsWith('3d-unmap-'))delete selectedObject3D()[key.slice(9)];
    else if(key.startsWith('3d-world-')){
      const world=project.stage3d;
      const objects=workshopLayout(key.slice(9),(kind,name)=>newObject3D(kind,id(),name));
      project.stage3d=validateStage3D({...world,shadows:true,objects:[...world.objects,...objects]},project.duration);
      project.use3D=true; object3DId=objects[0].id;
    }else if(key.startsWith('3d-group-')){
      if(!groupBlocking(project.stage3d.objects,key.slice(9),project.stage3d.spacing??1.25))throw new Error('Tag at least one stage object as a performer.');
    }else if(key==='3d-eyelines'){
      const world=project.stage3d, first=world.objects.find(o=>o.id===world.axisFirst),second=world.objects.find(o=>o.id===world.axisSecond);
      if(!first||!second||first===second)throw new Error('Choose two different performers first.');
      const yaw=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI;
      first.rotation=yaw(first,second);second.rotation=yaw(second,first);
    }else if(key==='3d-block-key'||key==='3d-block-clear'){
      const object=selectedObject3D();
      if(key==='3d-block-clear')delete object.blocking;
      else{
        const at=time(),keys=(object.blocking??[]).filter(k=>k.time!==at);
        if(keys.length>=128)throw new Error('This object already has 128 placement keys.');
        object.blocking=[...keys,{time:at,location:[object.x,Math.max(0,object.y),object.z],rotation:object.rotation}].sort((a,b)=>a.time-b.time);
      }
    }else if(key.startsWith('3d-motion-')){
      const object=selectedObject3D(), kind=key.slice(10);
      if(kind==='clear')delete object.motion;
      else{
        if(object.y<0)throw new Error('Keep the object at or above ground for physical motion.');
        delete object.drop;
        object.motion={kind,start:time(),vx:kind==='drop'?0:2,vz:0,launch:4,bounce:.25,friction:.45,trail:false};
      }
    }else if(key==='3d-power-cue')selectedObject3D().power.start=time();
    else if(key==='3d-remove'){
      const object=selectedObject3D();
      if(!object)return;
      project.stage3d.objects=project.stage3d.objects.filter(item=>item!==object);
      for(const key of ['axisFirst','axisSecond'])if(project.stage3d[key]===object.id)delete project.stage3d[key];
      for(const shot of [...project.shots,...pictureTrack(project).map(clip=>clip.item)]){
        if(shot?.camera3d?.focusObject===object.id)delete shot.camera3d.focusObject;
        if(shot?.camera3d?.attachment?.object===object.id)delete shot.camera3d.attachment;
      }
      for(const item of project.stage3d.objects)if(item.motion?.constraint?.anchor===object.id)delete item.motion.constraint;
      object3DId=null;
    }else if(key==='3d-drop'||key==='3d-undrop'){
      const object=selectedObject3D();
      if(!object)return;
      if(key==='3d-undrop')delete object.drop;
      else{
        if(object.y<=0)throw new Error('Raise the object above the stage before adding a drop.');
        delete object.motion;object.drop={start:time(),gravity:9.81};
      }
    }else if(key==='3d-aim'){
      const object=selectedObject3D();
      if(!object)return;
      const shot=selectedShot(), camera=shot.camera3d??={...defaultCamera3D};
      Object.assign(camera,{targetX:object.x,targetY:clamp(object.y+object.height/2,0,12),targetZ:object.z});
      if(camera.attachment)camera.attachment.enabled=false;
    }else{
      addObject3D(newObject3D(key.slice(3),id()));return;
    }
    stop();mark();redraw();
  }

  function sceneSetup(heading) {
    return heading('Scene',textField('Project title','scene-project-title',project.title,100)+
      textField('Scene name','scene-label',project.scene,100)+field('Scene length (seconds)','scene-length',project.duration,1,60,1/fps))+
      heading('Graphics & effects',button('Open graphics & effects workshop','data-action="scene-effects-workshop"')+'<p>'+((project.effects??[]).length)+' editable effects on this scene.</p>')+heading('Opening signature',button('Create Gatekeeper opening','data-action="ident-create"')+button('Open approved studio ident','data-action="ident-approved"')+'<label>Open reusable effects recipe<input type="file" data-field="effects-import" accept=".ltkvfx,application/json"></label>')+
      heading('Procedural set',select('Set recipe','procedural-recipe',Object.entries(setRecipes),proceduralRecipe)+
        field('Seed','procedural-seed',proceduralSeed,0,99999,1)+
        '<div class="actions">'+button('Generate editable set','data-action="procedural-generate"')+'</div>');
  }

  let utterancePart=0,utteranceMark=0;
  function dialogueControls(line,heading){
    const graph=line.utterance, take=activeTake(line), speech=graph?.segments.filter(segment=>segment.kind==='speech')??[];
    const part=Math.min(utterancePart,Math.max(0,speech.length-1)), segment=speech[part];
    const index=Math.min(utteranceMark,Math.max(0,(segment?.syllables.length??0)-1)),mark=segment?.syllables[index];
    return heading('Timed Utterance Graph',
      '<div class="actions">'+button(graph?'Recompile dialogue graph':'Compile dialogue graph','data-action="utterance-compile"')+
      button('Import graph','data-action="utterance-import"')+
      (graph?button('Export graph','data-action="utterance-export"')+button('Render directed take','data-action="utterance-render"'):'')+'</div>'+
      (segment?select('Speech segment','utterance-part',speech.map((value,i)=>[i,value.text.slice(0,60)]),part):'')+
      (mark?select('Syllable','utterance-mark',segment.syllables.map((value,i)=>[i,value.word+' · '+value.label]),index)+
        '<div class="group">'+field('Syllable emphasis','utterance-emphasis',mark.emphasis??0,0,1,.05)+
        field('Syllable articulation','utterance-articulation',mark.articulation??.55,0,1,.05)+
        field('Syllable pitch (semitones)','utterance-pitch_offset',mark.pitch_offset??0,-12,12,.1)+
        field('Syllable gain (dB)','utterance-gain_db',mark.gain_db??0,-30,18,.1)+
        field('Syllable rate','utterance-rate',mark.rate??4.3,.1,18,.1)+'</div>':'')
    )+heading('Take revisions','<div class="actions">'+
      (take?(take.pin?button('Save pinned take manifest','data-action="utterance-manifest"'):
        button('Pin selected take','data-action="utterance-pin"')):'')+
      button('Recover pinned take','data-action="utterance-recover"')+
      button('Recover latest local pin','data-action="utterance-recoverLatest"')+'</div>');
  }

  function recoveryTake(actorLine,take){
    const actor=selectedActor();
    if(!actorLine&&!actor)throw new Error('Add a cast member before recovering dialogue.');
    const transcript=take.pin.graph?.segments.filter(segment=>segment.kind==='speech').map(segment=>segment.text).join(' ')??'Recovered dialogue';
    const draft=actorLine?{...actorLine,takes:actorLine.takes.slice()}:
      {id:id(),actor:actor.id,start:time(),text:transcript,takes:[],active:null};
    const existing=draft.takes.find(candidate=>candidate.id===take.id);
    if(existing&&existing.pin?.sha256!==take.pin.sha256)throw new Error('That take ID already exists with another revision.');
    if(!existing)draft.takes.push(take);
    draft.active=take.id;
    if(take.pin.graph)draft.utterance=take.pin.graph;
    const lines=actorLine?project.lines.map(line=>line===actorLine?draft:line):[...project.lines,draft];
    readProject({...project,lines});
    project.lines=lines;lineId=draft.id;utterancePart=0;utteranceMark=0;
    stop();mark();switchTab('Voice');redraw();status('Pinned take recovered');
  }

  async function rememberTake(take){
    await api('take-recovery/save',JSON.stringify({format:takeSchema,version:1,take}));
  }

  async function dialogueAction(key){
    const line=selectedLine();
    if(key==='utterance-import'||key==='utterance-recover'){
      $(key==='utterance-import'?'utterance-file':'take-manifest-file').click();return;
    }
    if(key==='utterance-recoverLatest'){
      const current=project, revision=projectRevision;
      const document=await api('take-recovery/read').then(response=>response.json()), take=await recoverTake(document);
      if(project===current&&projectRevision===revision&&!exporting)recoveryTake(line,take);
      return;
    }
    if(!line)throw new Error('Select a dialogue line.');
    const take=activeTake(line), current=project, revision=projectRevision;
    const saved=()=>current===project&&revision===projectRevision&&!exporting;
    if(key==='utterance-export'||key==='utterance-manifest'){
      const document=key==='utterance-export'?line.utterance:{format:takeSchema,version:1,take};
      const suffix=key==='utterance-export'?'.ltkutterance':'.ltktake';
      await download(new Blob([JSON.stringify(document,null,2)],{type:'application/json'}),cleanName(line.text).slice(0,65)+suffix);
      return;
    }
    if(key==='utterance-compile'){
      if(line.utterance&&!confirm('Replace the current utterance graph?'))return;
      const result=await api('utterance/compile',JSON.stringify({text:line.text})).then(response=>response.json());
      if(!saved())return;
      line.utterance=graphDocument(result.graph);utterancePart=0;utteranceMark=0;
    }else if(key==='utterance-pin'&&take){
      const pin=await pinTake(take,null,id());
      if(!saved())return;
      await rememberTake({...take,pin});
      if(!saved())return;
      take.pin=pin;
    }else if(key==='utterance-render'){
      const actor=project.actors.find(value=>value.id===line.actor);
      const voice=voiceSource(actor),rack=automaticRack(line,voice);
      checkDialogueSlots(line,rack);
      const graph=JSON.parse(JSON.stringify(line.utterance));
      const trigger=$('panel').querySelector('[data-action=utterance-render]');
      trigger.disabled=true;
      status('Rendering the utterance graph locally…');
      try {
        const result=await api('utterance/render',JSON.stringify({graph,...voice})).then(response=>response.json());
        if(!saved())return;
        const transcript=graph.segments.filter(segment=>segment.kind==='speech').map(segment=>segment.text).join(' ');
        const audio='data:audio/wav;base64,'+result.audio;
        const blob=await fetch(audio).then(response=>response.blob());
        if(await newTake(line,blob,'Directed take '+(line.takes.length+1),{graph,transcript},rack))status('Directed take rendered and pinned');
      }finally{trigger.disabled=false;}
      return;
    }
    stop();mark();redraw();
  }

  function openCreative(){
    stop();resetActive=true;creatorMode=null;tab='Camera';redraw();
  }

  async function recordCreativeDialogue(expected){
    const source=project, pending=dialoguePending(project);
    if(!pending.length)return;
    const offscreen=line=>source.actors.some(actor=>actor.id===line.actor&&actor.voiceOnly);
    const jobs=dialoguePlan(source,pending,caps,checkDialogueSlots,voiceSource);
    const current=()=>project===source&&projectRevision===expected&&!exporting&&!sequenceLoading;
    directorBusy=true;publishIntelligenceActivity(true);
    try{
      const prepared=new Map();
      for(const [index,{line,voice}] of jobs.entries()){
        if(!current())throw new Error('The scene changed. Review the recording plan again.');
        status('Recording line '+(index+1)+' of '+pending.length+'…');
        const response=await api('voice',JSON.stringify({text:line.text,...voice}));
        const takes=await prepareDialogueTakes(await response.blob(),'Studio voice',line.text,
          {strict:!offscreen(line),voiceOnly:offscreen(line),blockLimit:line.plannedDuration});
        prepared.set(line.id,{...line,takes:[...line.takes,...takes],active:takes[takes.length-1].id});
      }
      if(!current())throw new Error('The scene changed. Review the recording plan again.');
      commitTimelineEdit({...project,lines:project.lines.map(line=>prepared.get(line.id)??line)});
      redraw();
    }finally{directorBusy=false;publishIntelligenceActivity();}
  }

  async function importLMMITake(fields,revision){
    const source=project, line=source.lines.find(item=>item.id===fields.line);
    if(!line)throw new Error('Choose an existing dialogue line.');
    const voiceOnly=source.actors.some(actor=>actor.id===line.actor&&actor.voiceOnly);
    if(!voiceOnly&&!caps.rhubarb)throw new Error('Install Rhubarb to align visible dialogue.');
    checkDialogueSlots(line,null);
    directorBusy=true;publishIntelligenceActivity(true);
    try{
      const {blob,provenance}=await importDialogueHandoff({receiptFile:fields.receipt,takeFile:fields.take,
        turn:fields.turn,text:line.text,authorized:fields.authorized,cleared:fields.cleared});
      const [take]=await prepareDialogueTakes(blob,'LMMI '+provenance.mission,line.text,
        {source:'lmmi-workshop',strict:!voiceOnly,voiceOnly,blockLimit:line.plannedDuration??source.duration-line.start});
      if(project!==source||projectRevision!==revision)throw new Error('The scene changed. Select the take again.');
      const updated={...take,lmmi:provenance};
      commitTimelineEdit({...source,lines:source.lines.map(item=>item===line?
        {...line,takes:[...line.takes,updated],active:updated.id}:item)});
      redraw();
      return provenance;
    }finally{directorBusy=false;publishIntelligenceActivity();}
  }

  const creative=mountCreativeWorkspace($('creative-workspace'),{
    production:lomSend,flush:flushObjects,correctPortrait:async request=>(await api('lii/correct',JSON.stringify(request))).json(),localImage:async request=>(await api('lii/generate',JSON.stringify(request))).json(),cinematicPack:async request=>(await api('lii/cinematic',JSON.stringify(request))).json(),cinematicMatte:async request=>(await api('lii/matte',JSON.stringify(request))).json(),illustrateCast:async request=>(await api('portrait/illustrate',JSON.stringify(request))).json(),traceCast:art=>autotracePortrait(art,api,true),
    recent:async()=>caps.lom?(await lomSend({action:'recentProjects'})).projects:null,
    reopen:async id=>{
      await flushObjects();
      const saved=await lomSend({action:'open',project:id});
      await openDatabase(saved);
    },
    create:async next=>{
      await showProject(next,{cut:blankSequence()});
      if(!caps.lom)mark();
      if(next.creator)openCreative();
      status(next.title+' · Project created');
    },
    createVault:()=>$('vault-master-file').click(),
    context:()=>({project,revision:projectRevision,caps,locked:exporting||sequenceLoading||directorBusy||preparingPortrait}),
    id,
    preview:(next,at=0,kind='change')=>{
      stop();resetCut=null;resetPreview=next;resetFrame=at;
      $('creative-preview-state').textContent=next?(kind==='pack'?'Live template preview':'Preview of proposed change'):'Current scene';
      $('creative-undo').disabled=Boolean(next)||!timelineUndo.length;
      $('creative-redo').disabled=Boolean(next)||!timelineRedo.length;
      seek(next?at:frame);
    },
    commit:(next,at)=>{
      stop();resetCut=null;resetPreview=null;commitTimelineEdit(next);redraw();
      if(Number.isInteger(at))seek(at);
    },
    seek:at=>{stop();seek(at);},
    stagePosition:ratio=>{
      const view=cameraView(project,frame/fps);
      return clamp(view.x/1280+(ratio-.5)*(canvas.width/1280)/view.scale,.1,.9);
    },
    thumbnail:(target,at,source=project)=>{
      if(!Number.isFinite(at))return;
      // Share the same compositor as playback and export, including asset links.
      stage(target,source,at/fps);
    },
    record:recordCreativeDialogue,
    importLMMITake,
    loadStarterSource:async pack=>{
      if(pack.source==='approved-guardian')return approvedIdent();
      throw Error('Unknown production source.');
    },
    loadStarterArt:async (...scenes)=>Promise.all([loadArt({actors:[...project.actors,...scenes.flatMap(scene=>scene.actors)]}),
      ...scenes.filter(scene=>scene.motionGraphics).map(scene=>loadMotionGraphics(scene.motionGraphics))]),
    playStarter:play,
    previewCut:async cut=>{
      stop();resetPreview=null;
      if(cut){
        const next=readSequence(cut);
        await loadWorkspaceArt(project,next);
        resetCut={positions:clipPositions(next.clips),frames:sequenceFrames(next.clips)};
      }else resetCut=null;
      $('creative-preview-state').textContent=cut?'Assembled cut preview':'Current scene';
      $('creative-undo').disabled=Boolean(cut)||!timelineUndo.length;
      $('creative-redo').disabled=Boolean(cut)||!timelineRedo.length;
      seek(cut?0:frame);
    },
    openCut:async cut=>{
      if(sequenceDirty&&!confirm('Open this cut and discard unsaved sequence changes?'))return;
      await openSequence(cut);
    },
    saveDocument:async(document,extension)=>{
      const file=new Blob([JSON.stringify(document)],{type:'application/json'});
      if(file.size>96_000_000)throw new Error('The editable document exceeds the 96 MB save limit.');
      return download(file,cleanName(document.title)+'.'+extension);
    },
    open:async (key,destination)=>{
      if(key==='new-production'){
        await newProject();
      }
      else if(key==='tools')switchTab(destination||'Camera');
      else if(key==='score-wav')await action('bounce-score');
      else if(key==='reel-captions')await captionAction('dialogue');
      else if(key==='artwork')await characterAction('character-new');
      else if(key==='modular-character')await characterAction('character-modular-new');
      else if(key==='open')$('open').click();
      else if(key==='save')await saveStudioProject();
      else if(key==='recovery')await saveStudioProject({recovery:true});
      else if(key==='export'){
        if(project.emptyStage&&!visibleCast().length&&!using3D()&&!project.titles?.length&&!project.motionGraphics)throw new Error('Add something to the scene before rendering it.');
        await exportCut();
      }
    }
  });

  function drawCreativeExperience(){
    document.body.classList.toggle('creating',resetActive);
    document.body.classList.toggle('film-editor',project.creator?.objective==='animation'||sequencing()&&
      sequence.clips.some(clip=>clip.scene.creator?.objective==='animation'));
    const workspace=document.querySelector('.workspace');
    workspace.classList.toggle('reset-mode',resetActive);
    if(!resetActive)workspace.classList.remove('creative-launch','canvas-mode','starter-unavailable','starter-browsing');
    $('creative-home').textContent=resetActive?'Editor':'Projects';
    if(resetCut)$('creative-preview-state').textContent='Assembled cut preview';
    else if(!resetPreview)$('creative-preview-state').textContent='Current scene';
    $('creative-undo').disabled=Boolean(resetPreview||resetCut)||!timelineUndo.length;
    $('creative-redo').disabled=Boolean(resetPreview||resetCut)||!timelineRedo.length;
    if(resetActive)creative.render();
  }

  $('character-creator-open').addEventListener('click',()=>{window.lightekNativeCommand('character-modular-new');});
  $('creative-home').addEventListener('click',()=>{
    if(exporting||sequenceLoading||directorBusy||preparingPortrait)return;
    if(resetActive&&(creative.hasPreview()||resetCut)){status('Apply or discard the preview first.',true);return;}
    if(resetActive)switchTab('Camera');
    else openCreative();
  });
  $('creative-play').addEventListener('click',()=>play().catch(report));
  $('creative-scrub').addEventListener('input',event=>{stop();seek(Number(event.target.value));});
  $('creative-undo').addEventListener('click',()=>restoreTimelineEdit('undo'));
  $('creative-redo').addEventListener('click',()=>restoreTimelineEdit('redo'));

  function drawCreator() {
    const view=$('creator-workspace');
    view.hidden=!creatorMode;
    $('creator-toggle').setAttribute('aria-expanded',String(Boolean(creatorMode)));
    document.querySelector('.workspace').classList.toggle('creator-mode',Boolean(creatorMode));
    if(!creatorMode){view.replaceChildren();return;}
    const brief=project.creator, selected=brief&&creatorObjectives[brief.objective];
    const mode=(value,label)=>button(label,'data-creator-mode="'+value+'" aria-pressed="'+String(creatorMode===value)+'"');
    const browse='<div class="creator-actions">'+mode('guided','Guided creation')+
      mode('assisted','Work with Nevaeh')+mode('manual','Manual editing')+'</div>';
    const objectiveCards=Object.entries(creatorObjectives).map(([id,item])=>
      '<button type="button" data-creator-objective="'+id+'" aria-pressed="'+String(brief?.objective===id)+'"><strong>'+
      escapeHTML(item.label)+'</strong><small>'+escapeHTML(item.prompt)+'</small></button>').join('');
    const steps=selected?creatorEvidence(project,sequence):null;
    const guide=selected?'<ol class="creator-steps">'+selected.steps.map(([label,tab,key])=>
      '<li>'+button(label,key==='product'?'data-creator="product"':'data-tab="'+tab+'"')+
      '<small>'+escapeHTML(steps[key])+'</small></li>').join('')+'</ol>':'';
    const suggestions=['Build an interior','Build a park','Create a table lamp','Draft my screenplay','Generate dialogue'];
    const assistant='<form id="creator-request-form" class="creator-brief"><label>What should Nevaeh do?'+
      '<textarea name="request" rows="2" maxlength="600">'+escapeHTML(creatorRequest)+'</textarea></label>'+
      '<div class="creator-actions"><button type="submit" class="accent">Review action</button></div></form>'+
      '<div class="creator-actions">'+suggestions.map(text=>button(text,'data-creator-suggestion="'+escapeHTML(text)+'"')).join('')+'</div>'+
      (creatorProposal?'<div class="creator-proposal"><strong>'+escapeHTML(creatorProposal.label)+'</strong>'+
        (creatorProposal.operation==='set'?'<p>Uses the current set seed. Studio asks before replacing a measured set.</p>':'')+
        (creatorProposal.operation==='dialogue'?'<p>Creates stock-voice takes. Visible performers use Rhubarb for lip sync.</p>':'')+
        '<div class="creator-actions">'+button('Run action','data-creator="execute" class="accent"')+
        button('Discard action','data-creator="discard"')+'</div></div>':'')+
      (creatorMessage?'<p role="status">'+escapeHTML(creatorMessage)+'</p>':'');
    const product=creatorProduct?'<form id="creator-product-form" class="creator-proposal">'+
      '<strong>Table lamp</strong><div class="creator-product">'+
      '<label>Product name<input name="productName" type="text" maxlength="55" value="'+escapeHTML(creatorProductFields.productName??'')+'" required></label>'+
      '<label>Height (m)<input name="height" type="number" min=".75" max="3" step=".01" value="'+escapeHTML(creatorProductFields.height??1.2)+'" required></label>'+
      '<label>Enamel color<input name="color" type="color" value="'+escapeHTML(creatorProductFields.color??'#266d68')+'"></label>'+
      '<label>Length (seconds)<input name="seconds" type="number" min="15" max="30" value="'+escapeHTML(creatorProductFields.seconds??18)+'" required></label></div>'+
      '<button type="submit" class="accent">Preview product and shots</button></form>':'';
    view.innerHTML=browse+'<h1>'+escapeHTML(selected?.label??'What do you want to make?')+'</h1>'+
      (creatorMode==='assisted'?assistant:
        (selected?'<label class="creator-brief">Creative intention<textarea id="creator-intent" rows="2" maxlength="600">'+
          escapeHTML(brief.intent)+'</textarea></label>'+guide+
          '<details><summary>Change production objective</summary><div class="creator-objectives">'+objectiveCards+'</div></details>':
          '<div class="creator-objectives">'+objectiveCards+'</div>'))+product;
  }

  function changeCreatorMode(mode){
    stop();
    creatorMode=mode==='manual'?null:mode;
    drawCreator();
    renderFrame();
    if(mode==='manual')$('creator-toggle').focus();
    else $('creator-workspace').querySelector('[aria-pressed=true]')?.focus();
  }

  async function executeCreator(){
    const proposal=creatorProposal;
    if(!proposal)return;
    if(proposal.revision!==projectRevision)throw new Error('The project changed. Review a fresh action before running it.');
    switch(proposal.operation){
      case 'product':
        creatorProduct=true;drawCreator();$('creator-product-form').elements.productName.focus();break;
      case 'set':
        switchTab('Set');proceduralRecipe=proposal.choice;await action('procedural-generate');break;
      case 'screenplay':
        switchTab('Nevaeh');await directorAction('director-production');break;
      case 'dialogue':
        if(!project.lines.length)throw new Error('Add dialogue to the scene before generating takes.');
        switchTab('Nevaeh');await directorAction('director-production-dialogue');break;
    }
    creatorProposal=null;
    drawCreator();
  }

  $('creator-toggle').addEventListener('click',()=>changeCreatorMode(creatorMode?'manual':'guided'));
  $('creator-workspace').addEventListener('click',event=>{
    if(exporting||sequenceLoading||directorBusy)return;
    const target=event.target.closest('button');
    if(!target)return;
    const {creatorMode:mode,creatorObjective,creator:command,creatorSuggestion}=target.dataset;
    if(mode){changeCreatorMode(mode);return;}
    if(creatorObjective){
      if(!Object.prototype.hasOwnProperty.call(creatorObjectives,creatorObjective))return;
      project.creator={objective:creatorObjective,intent:project.creator?.intent??''};
      creatorProposal=null;creatorProduct=false;markProject();drawCreator();$('creator-intent').focus();
    }else if(creatorSuggestion){
      creatorRequest=creatorSuggestion;creatorProposal=null;creatorMessage='';drawCreator();
      $('creator-request-form').elements.request.focus();
    }else if(command==='execute')executeCreator().catch(report);
    else if(command==='discard'){creatorProposal=null;creatorProduct=false;drawCreator();}
    else if(command==='product'){
      creatorProduct=true;drawCreator();$('creator-product-form').elements.productName.focus();
    }
  });
  $('creator-workspace').addEventListener('input',event=>{
    if(exporting||sequenceLoading||directorBusy)return;
    const input=event.target;
    if(input.id==='creator-intent'&&project.creator){
      project.creator.intent=input.value;markProject();
    }else if(input.form?.id==='creator-product-form'){
      creatorProductFields={...creatorProductFields,[input.name]:input.value};
    }else if(input.name==='request'){
      creatorRequest=input.value;
      creatorProposal=null;
      input.form.parentElement.querySelector('.creator-proposal')?.setAttribute('hidden','');
    }
  });
  $('panel').addEventListener('submit',async event=>{
    if(event.target.id==='chibi-author-form'){
      event.preventDefault();if(exporting||sequenceLoading||chibiBusy)return;
      const current=project,revision=projectRevision,values=Object.fromEntries(new FormData(event.target));
      chibiBusy=true;status('Painting and binding original character…');
      try{
        const result=await createAuthoredRig(values);
        if(current===project&&revision===projectRevision&&!exporting){
          const actor=selectedActor(),name=values.name.trim()||'New character';
          if(chibiMode!=='new'&&actor?.chibiRig?.mode==='authored'){
            const old=actor.chibiRig,next=result.rig;
            next.bones=JSON.parse(JSON.stringify(old.bones));next.animations=JSON.parse(JSON.stringify(old.animations));next.clips=JSON.parse(JSON.stringify(old.clips));
            if(old.manual)next.manual=JSON.parse(JSON.stringify(old.manual));
            for(const part of next.parts){const previous=old.parts.find(p=>p.name===part.name);if(previous){for(const k of ['depth','z','x','y','w','h'])part[k]=previous[k];}}
            validateChibiRig(next);
            if(chibiMode==='edit'){
              const replacement={...actor,name,art:result.art,chibiRig:next};const candidate={...project,actors:project.actors.map(a=>a.id===actor.id?replacement:a)};readProject(candidate);await loadWorkspaceArt(candidate);
              if(current===project&&revision===projectRevision&&!exporting){Object.assign(actor,replacement);mark();chibiOpen=false;chibiMode='new';redraw();}
            }else{await addChibi(result,name);}
          }else await addChibi(result,name);
          chibiMode='new';
        }
      }catch(error){report(error);}finally{chibiBusy=false;drawPanel();}
      return;
    }
    if(event.target.id!=='fabrication-form')return;
    event.preventDefault();
    if(exporting||sequenceLoading||directorBusy)return;
    const source=project, revision=projectRevision, values=Object.fromEntries(new FormData(event.target));
    const submit=event.target.querySelector('[type=submit]');
    submit.disabled=true;
    try{
      const {fabricateCharacter}=await import('./character-fabrication.mjs');
      if(project!==source||projectRevision!==revision||exporting||sequenceLoading)return;
      await installCharacter(fabricateCharacter({...values,name:values.characterName,id:id()}));
      if(project===source){fabricationOpen=false;drawPanel();}
    }catch(error){report(error);}
    finally{submit.disabled=false;}
  });
  $('creator-workspace').addEventListener('submit',event=>{
    event.preventDefault();
    if(exporting||sequenceLoading||directorBusy)return;
    const form=event.target;
    try{
      if(form.id==='creator-request-form'){
        creatorProposal=null;
        const command=interpretCreator(creatorRequest);
        creatorProposal={...command,revision:projectRevision};
        creatorMessage='';drawCreator();
        $('creator-workspace').querySelector('[data-creator=execute]').focus();
      }else if(form.id==='creator-product-form'){
        const values=new FormData(form);
        const scene=productDraft(project,{name:values.get('productName'),height:Number(values.get('height')),
          seconds:Number(values.get('seconds')),color:values.get('color'),id});
        directorDraft={scene,marks:[],source:'product',revision:projectRevision};
        directorFrame=0;
        switchTab('Nevaeh');status('Product and camera draft ready for review');
      }
    }catch(error){
      if(form.id==='creator-request-form'){
        creatorMessage=error.message;drawCreator();$('creator-request-form').elements.request.focus();
      }else report(error);
    }
  });

  function drawPanel() {
    drawCreativeExperience();
    drawCreator();
    drawScoreWorkspace();
    drawVoiceRack();
    drawPlanWorkspace();
    drawStoryboard();
    drawSeriesBible();
    drawChunks();
    const section=$('panel');
    drawModeNavigation();
    const heading=(title,body)=>{
      const key=tab+':'+title;
      return `<details class="inspector-card" data-inspector-card="${escapeHTML(key)}"${collapsedInspectorCards.has(key)?'':' open'}>
        <summary><h3>${escapeHTML(title)}</h3></summary><div class="inspector-card-body">${body}</div></details>`;
    };
    const ident=!sequencing()&&!directing()&&project.motionGraphics?.cards.length===1&&project.motionGraphics.cards[0].kind==='guardian'?project.motionGraphics.cards[0]:null;
    if(ident&&['Camera','Set','Light','Artwork'].includes(tab)){
      section.innerHTML=heading('Graphics & effects',button('Open graphics & effects workshop','data-action="scene-effects-workshop"'))+heading('Opening signature',select('Performance','ident-mode',[['walk','Stand, walk and kneel'],['kneel','Orb to kneeling pose']],ident.poseMode??'walk')+select('Material finish','ident-finish',[['strike','Cinematic strike'],['pulse','Cinematic pulse'],['regalia','Gatekeeper regalia'],['classic','Classic plasma']],ident.finish??'classic')+textField('Wordmark','ident-heading',ident.heading,16)+
        field('Plasma intensity','ident-plasma',ident.plasma,.15,1,.05)+field('Liquid light','ident-gel',ident.gel,.15,1,.05)+
        (ident.poseMode==='kneel'?'':field('Forward travel','ident-approach',ident.approach,.25,1,.05))+button('Save editable effects recipe','data-action="effects-save"')+'<label>Open reusable effects recipe<input type="file" data-field="effects-import" accept=".ltkvfx,application/json"></label>')+
        heading('Background plate',button(ident.backdrop?'Edit backdrop layers':'Compose from source artwork','data-action="ident-compose-backdrop"')+'<label>Replace background with a prepared portrait image<input type="file" data-field="ident-hall" accept="image/png,image/jpeg,image/webp"></label><label>Replace character (transparent PNG)<input type="file" data-field="ident-art" accept="image/png"></label>')+
        heading('Performance cues',Object.entries(ident.choreography).filter(([k])=>k!=='orb').map(([k,v])=>field(k[0].toUpperCase()+k.slice(1)+' (seconds)','ident-time-'+k,v,.25,ident.seconds-.08,.05)).join(''))+
        heading('Soundtrack',(ident.sound?'<p>'+escapeHTML(ident.sound.label)+'</p>'+field('Soundtrack level','ident-gain',ident.sound.gain,0,1,.05)+button('Remove soundtrack','data-action="ident-remove-sound"'):'<p>No soundtrack attached.</p>')+
          (strikeCueCompatible(ident)?button('Use synchronized strike score','data-action="ident-strike-score"'):'')+'<label>Replace with your own audio<input type="file" data-field="ident-audio" accept="audio/*"></label>'+
          '<label>Source excerpt start (seconds)<input id="ident-source-start" type="number" min="0" step=".01" value="0"></label>'+
          '<label>Playback speed (%)<input id="ident-source-speed" type="number" min="50" max="125" step="1" value="100"></label>'+
          '<label>Lead-in lift (%)<input id="ident-source-lift" type="number" min="100" max="250" step="5" value="100"></label>'+
          '<label><input id="ident-source-cinematic" type="checkbox"> Cinematic subsonic filter and peak match</label>'+
          '<label>Cut excerpt from local audio or MP4<input type="file" data-field="ident-excerpt" accept="audio/*,video/mp4"></label>');
    } else if(tab==='Chunks'){
      section.innerHTML=chunkPanel(heading);
    } else if(tab==='Plan') {
      drawPlanInspector();
    } else if(tab==='Storyboard'){
      section.innerHTML=storyboardInspector(heading);
    } else if(tab==='Bible'){
      section.innerHTML=characterPanel(heading,selectedActor());
    } else if(tab==='Captions'){
      section.innerHTML=captionsPanel(heading);
    } else if(tab==='Voice FX'){
      section.innerHTML=heading('Dialogue',button('Open in Voice','data-tab="Voice"')+
        button('Music workspace','data-tab="Music"'));
    } else if(sequencing()) {
      section.innerHTML=sequencePanel(heading);
    } else if(tab==='Nevaeh') {
      section.innerHTML=directorPanel(heading);
    } else if(tab==='3D') {
      section.innerHTML=stage3DPanel(heading);
    } else if(tab==='Camera') {
      const s=selectedShot();
      const profile=s.focal+':'+(s.squeeze ?? 1);
      section.innerHTML=heading('Graphics & effects',button('Open graphics & effects workshop','data-action="scene-effects-workshop"')+'<p>'+((project.effects??[]).length)+' editable effects on this scene.</p>')+heading(s.name, select('Shot','shot',project.shots.map(s=>[s.id,s.name]),s.id)+
        textField('Shot name','shot-name',s.name,100)+
        select('Lens','lens-profile',lensProfiles,lensProfiles.some(([key])=>key===profile)?profile:'')+
        field('Focal length (mm)','focal',s.focal,lensKits[s.camera3d?.lensKit]?.[5]??8,lensKits[s.camera3d?.lensKit]?.[6]??800,.1)+
        select('Sensor gate','camera-gate',Object.entries(cameraGates).map(([key,gate])=>[key,gate.label]),s.gate ?? 'full')+
        field('Anamorphic squeeze','squeeze',s.squeeze ?? 1,1,2.2,.05)+
        (using3D()?camera3DPanel(s):select('Frame target','target',[['both','Whole set'],
          ...visibleCast().map(a=>[a.id,a.name])],s.target)+
          '<div class="group">'+field('Frame X (%)','frameX',s.frameX ?? 0,-25,25,1)+
          field('Frame Y (%)','frameY',s.frameY ?? 0,-25,25,1)+'</div>')+
        (s.timelineHidden?'':field('Cut in (seconds)','cut',s.start,0,project.duration-.05))+
        select('Camera move','camera-move',Object.entries(using3D()?{
          locked:'Locked',push:'Dolly in',pull:'Dolly back',left:'Orbit left',right:'Orbit right'
        }:cameraMoves),s.move ?? 'locked')+
        (s.move && s.move!=='locked'?field('Move amount (%)','moveAmount',s.moveAmount ?? 12,1,25,1):'')+
        '<div class="actions">'+button('Add cut at playhead','data-action="add-cut"')+'</div>')+(using3D()?'':cameraFocus(s));
    } else if(tab==='Light') {
      section.innerHTML=lightingPanel(heading);
    } else if(tab==='Set') {
      const c=project.chair, link=c.attachment;
      const planter=project.planter ?? setAnchors.planter;
      const ground=project.ground ?? {surface:'room'};
      const indoors=ground.surface==='room';
      const weather=project.weather ?? {kind:'clear',intensity:50,wind:15};
      const anchors=[['',indoors?'Room (absolute)':'Set (absolute)'],
        ...Object.entries(setAnchors).filter(([id])=>indoors||id==='floor').map(([id,anchor])=>[id,anchor.label])];
      const groundFields=indoors?'':`<label>Surface color<input type="color" data-field="ground-color" value="${ground.color ?? groundSurfaces[ground.surface].color}"></label>`;
      const roadWidth=ground.surface==='road'?field('Road width (%)','road-width',ground.roadWidth ?? 64,20,100,1):'';
      const planterFields=indoors?heading('Planter','<div class="group">'+
        field('Planter horizontal position','planter-x',Number(planter.x.toFixed(3)),0,1,.001)+
        field('Planter depth','planter-depth',Number(planter.depth.toFixed(3)),.65,1.8,.001)+'</div>'):'';
      const placement=link
        ? field('Horizontal offset','chair-offsetX',Number(link.offsetX.toFixed(3)),-horizontalOffsetLimit,horizontalOffsetLimit,.001)
          + field('Depth offset','chair-offsetDepth',Number(link.offsetDepth.toFixed(3)),-1.15,1.15,.001)
        : field('Horizontal position','chair-x',c.x,0,1)+field('Depth','chair-depth',c.depth,.65,1.8);
      const world=heading('World conditions',select('Weather','weather-kind',Object.entries(weatherPresets),weather.kind)+
        (weather.kind==='clear'?'':field('Weather intensity (%)','weather-intensity',weather.intensity,0,100,1)+
          (weather.kind==='fog'?'':field('Wind (%)','weather-wind',weather.wind,-100,100,1))));
      const builder=sceneSetup(heading)+measuredInspector(heading);
      if(project.measuredSet){section.innerHTML=builder+world;return;}
      if(project.emptyStage){
        section.innerHTML=builder+heading('Empty stage','<div class="actions">'+
          button('Set ground surface','data-action="stage-ground"')+'</div>')+world;
        return;
      }
      section.innerHTML=builder+heading('Ground',
        select('Ground surface','ground-surface',Object.entries(groundSurfaces).map(([id,surface])=>[id,surface.label]),ground.surface)+
        groundFields+roadWidth)+heading('Chair',
        `<label class="inline"><input type="checkbox" data-field="show-chair" ${project.showChair!==false?'checked':''}> Show chair</label>`+
        (project.showChair===false?'':select('Style','style',Object.entries(chairNames),c.style)+
        select('Upholstery','finish',[['WEAVE','Linen weave'],['LEATHER','Cognac leather'],['VELVET','Burgundy velvet'],['RATTAN','Honey rattan']],c.finish)+
        select('Place relative to','chair-anchor',anchors,link?.target ?? '')+
        '<div class="group">'+placement+field('Height (m)','chair-height',c.height,.4,1.5)+'</div>'))+planterFields+
        world;
    } else if(tab==='Artwork') {
      section.innerHTML=artworkPanel(heading);
    } else if(tab==='Rig') {
      const a=selectedActor();
      if(!a){section.innerHTML=characterPanel(heading,a);return;}
      const r=a.rig, pose=selectedPose(a);
      section.innerHTML=characterPanel(heading,a)+heading(a.name,
        select('Actor','actor',visibleCast().map(v=>[v.id,v.name]),a.id)+
        (a.chibiRig?'':'<label class="inline"><input type="checkbox" data-field="rig" '+(rig?'checked':'')+'> Show skeleton</label>')+
        '<div class="group">'+field('Height (m)','height',r.height,1,2.5)+(a.chibiRig?'':field('Shoulders (m)','shoulderWidth',r.shoulderWidth,.24,.75)+
        field('Upper arm (m)','upperArm',r.upperArm,.15,.55)+field('Forearm (m)','forearm',r.forearm,.15,.50)+
        field('Left wrist X','left-x',r.left.wrist[0],0,1)+
        field('Left wrist Y','left-y',r.left.wrist[1],0,1)+field('Right wrist X','right-x',r.right.wrist[0],0,1)+
        field('Right wrist Y','right-y',r.right.wrist[1],0,1))+'</div>'+
        (a.chibiRig?'':'<label>Replace portrait artwork<input type="file" data-field="art" accept="image/png,image/jpeg,image/webp"></label>'))+
        heading('Staging', (pose?select('Staging keyframe','pose-time',a.poses.map(key=>[key.time,format(key.time)]),pose.time):'')+
        '<div class="group">'+field('Horizontal position','actor-x',pose?.x ?? a.x,0,1,.001)+
        field('Depth','actor-depth',pose?.depth ?? a.depth,.65,1.8,.001)+
        field('Head angle (°)','headAngle',pose?.headAngle ?? r.headAngle,-35,35,1)+'</div>'+
        '<div class="actions">'+button('Add staging key at playhead','data-action="key-pose"')+
        (pose?button('Remove selected staging key','data-action="remove-pose"'):'')+'</div>');
    } else if(tab==='Voice') {
      const line=selectedLine();
      const speaker=line&&project.actors.find(actor=>actor.id===line.actor);
      const add=(visibleCast().length?button('Add dialogue at playhead','data-action="add-line"'):'')+
        button('Add narration at playhead','data-action="add-narration"');
      if(!line){section.innerHTML=heading('Dialogue',add)+heading('Recovery',button('Recover pinned take','data-action="utterance-recover"')+button('Recover latest local pin','data-action="utterance-recoverLatest"'));return;}
      section.innerHTML=heading('Dialogue',
        select('Line','line',project.lines.map(l=>[l.id,l.text.slice(0,49)]),line.id)+
        select('Speaker','speaker',project.actors.map(a=>[a.id,a.name]),line.actor)+
        `<label>Script<textarea data-field="line-text" aria-label="Script" maxlength="450">${escapeHTML(line.text)}</textarea></label>`+
        field('Start (seconds)','line-start',line.start,0,project.duration-.05)+
        (speaker?.voiceOnly?select('Narration voice','narrator-voice',[['warm','Warm'],['deep','Deep']],speaker.voice):'')+
        '<div class="group">'+select('Delivery','delivery',expressionOptions,line.delivery||'neutral')+
        select('Listener reaction','reaction',expressionOptions,line.reaction||'neutral')+
        field('Dialogue level (%)','line-level',Math.round((line.level ?? 1)*100),0,100,1)+'</div>'+
        select('Selected take','take',[['','Silence'],...line.takes.map(t=>[t.id,t.label])],line.active||'')+
        (activeTake(line)&&!speaker?.voiceOnly?field('Mouth timing (ms)','lip-offset',activeTake(line).lipOffset ?? 0,-1000,1000,10)+
          '<p>Negative moves the mouth earlier. Positive moves it later.</p>':'')+
        '<div class="actions">'+button('Generate take','data-action="voice"')+button('Generate native phoneme-timed take','data-action="voice-native-phoneme"')+
        button('Audition','data-action="audition" '+(!activeTake(line)?'disabled':''))+
      (caps.rhubarb&&!speaker?.voiceOnly?button('Align selected take','data-action="align" '+(!activeTake(line)?'disabled':'')):'')+'</div>'+
        '<label>Add recorded take<input type="file" data-field="audio" accept="audio/*"></label>'+
        (caps.customVoice?((!activeBible(project)||bibleForActor(project,line.actor))
          ?select('Pocket TTS voice','voice-preset',pocketVoicePresets,pocketPreset(project.actors.find(actor=>actor.id===line.actor)))
          :button('Link a Character Bible Entry','data-tab="Bible"'))+
          (savedVoice(line.actor)?'<p>Using the saved voice reference from the Character Bible.</p>':'')+
          '<label>Optional voice reference<input type="file" data-field="reference" accept="audio/*"></label>'+
          (references.has(line.actor)?'<p>Custom reference overrides this preset for the session.</p>'+
            button('Use built-in voice','data-action="clear-reference"'):''):'')+
        '<div class="actions">'+add+'</div>'+
        '<p>'+ (speaker?.voiceOnly?'Off-screen voice · mix and trim on the dialogue track.':activeTake(line)?.alignment==='rhubarb'?'Transcript-aligned lip sync.':
        activeTake(line)?.source==='lmmi-native-phoneme'?'Native voice · generated phoneme timing, not recorded-voice alignment.':
        caps.rhubarb?'Rhubarb ready for new or existing WAV takes.':'Audio-driven preview. Install Rhubarb for lip sync.')+'</p>'+
        button('Local dependency setup','data-action="local-dependency-setup"')+
        button('Voice effects & pitch stepper','data-action="rack-open"'))+dialogueControls(line,heading);
    } else if(tab==='Queue') {
      section.innerHTML=queuePanel(heading);
    } else if(tab==='Finish') {
      const title=selectedTitle();
      const controls=title?select('Lower third','title-choice',project.titles.map(item=>[item.id,item.text]),title.id)+
        textField('Headline','title-headline',title.text,64)+textField('Second line','title-detail',title.detail,80)+
        '<div class="group">'+field('Title start (seconds)','title-start',title.start,0,Math.max(title.start,project.duration-1/fps))+
        field('Title duration (seconds)','title-length',title.duration,Math.min(1/fps,project.duration-title.start),project.duration-title.start)+'</div>':'';
      section.innerHTML=heading('Lower thirds',controls+'<div class="actions">'+
        button('Add lower third at playhead','data-action="add-title"')+
        (title?button('Remove lower third','data-action="remove-title"'):'')+'</div>')+(title?titleTypography(heading,title):'');
    } else if(tab==='Music') {
      section.innerHTML=heading('Score',
        '<label class="inline"><input type="checkbox" data-field="music" '+(project.music?'checked':'')+'> Include score</label>'+
        field('Tempo (BPM)','bpm',project.bpm,40,200,1)+field('Score gain','musicGain',project.musicGain,0,1)+
        '<label>Optional old picture melody (clear to disable)<textarea data-field="score-notes">'+project.scoreNotes.join(' ')+'</textarea></label>'+
        '<div class="actions">'+button(beatPlaying?'Stop beat':'Loop beat','data-action="play-beat"')+
        button('Play with picture','data-action="review"')+button('Bounce score WAV','data-action="bounce-score"')+
        button('Bounce full mix WAV','data-action="bounce"')+'</div>');
    } else {
      const info=project.blend;
      if(!info){section.innerHTML='';return;}
      const cameras=info.objects.filter(x=>x.camera);
      section.innerHTML=heading('Legacy scene',
        `<p>${escapeHTML(info.name)} · ${info.objects.length} objects · ${cameras.length} cameras</p>`+
        cameras.map(c=>`<p>${escapeHTML(c.name)} · ${c.camera.lens.toFixed(1)} mm</p>`).join('')+
        info.notes.map(note=>`<p>${escapeHTML(note)}</p>`).join(''));
    }
    if(!['Storyboard','Plan','Nevaeh','Voice FX','Queue'].includes(tab)){
      section.insertAdjacentHTML('afterbegin',timelineInspector(heading));
    }
  }

  function redraw() {
    $('title').textContent=sequencing()?sequence.title:project.title;
    $('subtitle').textContent=sequencing()?'Sequence':project.show;
    $('set-label').textContent=using3D()?'3D stage':project.measuredSet?.name ?? (project.emptyStage?'Empty stage':(groundSurfaces[project.ground?.surface]?.label ?? 'Room set'));
    $('scene-name').textContent=project.scene; $('duration').textContent=format(displayDuration());
    $('scrub').max=Math.max(0,frameCount()-1);
    $('cast').innerHTML=visibleCast().map(a=>`<button data-actor="${escapeHTML(a.id)}"><img class="avatar" alt="" src="${escapeHTML(a.art)}">${escapeHTML(a.name)}</button>`).join('');
    $('shot-list').innerHTML=project.shots.map(s=>button(s.name,`data-shot="${escapeHTML(s.id)}" class="${s.id===shotId?'current':''}"`)).join('');
    timeline();drawPanel();seek(displayFrame());
  }

  function timeline() {
    updateTimelineHistoryControls();
    const d=displayDuration(), pct=t=>`${d?clamp(t/d,0,1)*100:0}%`;
    const clip=(label,at,duration,kind,attribute,active=false)=>{
      const editable=attribute.includes('data-nle=');
      const handles=editable&&!attribute.includes('data-caption-linked')?'<span class="trim-handle" data-trim="left" aria-hidden="true"></span><span class="trim-handle trim-end" data-trim="right" aria-hidden="true"></span>':'';
      return `<button type="button" class="clip ${kind} ${active?'active':''}" ${attribute}${editable?` aria-pressed="${active}"`:''} style="left:${pct(at)};width:${pct(Math.min(duration,d-at))}" title="${escapeHTML(label)}">${handles}${escapeHTML(label)}</button>`;
    };
    const scene=monitorProject(), draft=directing();
    const row=(name,content,clazz='')=>`<div class="row ${clazz}"><span>${name}</span><div class="track">${content}</div></div>`;
    const marks=Math.ceil(5*Number($('timeline-zoom').value));
    const ruler=Array.from({length:marks},(_,i)=>`<span class="tick" style="left:${pct(i*d/marks)}">${Number((i*d/marks).toFixed(1))}s</span>`).join('');
    $('lanes').dataset.liveShot='';
    const playhead='<div class="play-line"></div><div class="edit-marker" hidden></div>';
    if(sequencing()){
      const video=positions.map(({clip:entry,start,end})=>clip(entry.name,start/fps,(end-start)/fps,'sequence',
        `data-sequence-clip="${escapeHTML(entry.id)}"`,entry.id===selectedClip()?.id)).join('');
      const editorial=(sequence.editorial?.tracks??[]).map((track,i)=>row(escapeHTML(track.name),track.clips.map((item,j)=>
        clip(item.name,item.start/fps,(item.end-item.start)/fps,track.kind==='Audio'?'voice':'sequence',
          `data-editorial-track="${i}" data-editorial-clip="${j}"`,i===trackIndex&&j===trackClip)).join(''))).join('');
      $('lanes').innerHTML=row('',d?ruler:'','ruler')+row('Scenes',video)+editorial+playhead;
      return;
    }
    const clips=timelineClips(scene);
    const nleRow=(kind,label,add)=>{
      const actions=draft?'':button('+','class="track-add" aria-label="'+add+'" title="'+add+'" data-action="timeline-add-'+kind+'"');
      const items=clips.filter(clip=>clip.kind===kind).map(item=>{
        const {id,start,length}=item;
        const name=kind==='picture'?item.item.name:kind==='voice'
          ?scene.actors.find(a=>a.id===item.item.actor)?.name??'Dialogue':kind==='caption'?item.item.text||'Caption':'Scene score';
        const legacy=kind==='picture'?'shot':kind==='voice'?'line':kind==='caption'?'caption':'score';
        const data=`data-${draft?'draft-':''}${legacy}="${escapeHTML(id)}"`+
          (draft?'':` data-nle="${kind}" data-nle-id="${escapeHTML(id)}"`)+
          (kind==='caption'&&item.item.link?' data-caption-linked':'');
        const presentation=item.item.media?' media':item.item.renderPlaceholder?' reference-underlay':'';
        return clip(name,start/fps,length/fps,kind+presentation,data,!draft&&selectedNle?.kind===kind&&selectedNle.id===id);
      }).join('');
      return `<div class="row"><span>${label}${actions}</span><div class="track">${items}</div></div>`;
    };
    $('lanes').innerHTML=row('',ruler,'ruler')+
      nleRow('picture','Picture','Add picture clip')+
      nleRow('voice','Dialogue','Add dialogue clip')+
      nleRow('music','Score','Add score clip')+
      nleRow('caption','Captions','Add caption clip')+
      (!draft?scene.actors.filter(a=>a.chibiRig).map(a=>Object.keys(a.chibiRig.animations).map(motion=>{
        const entries=a.chibiRig.clips.map((item,i)=>({...item,i})).filter(item=>item.name===motion&&item.start<d);
        return entries.length?row(escapeHTML(a.name+' · '+motion),entries.map(item=>clip(motion,item.start,item.duration,'animation',
          'data-chibi-actor="'+escapeHTML(a.id)+'" data-chibi-clip="'+item.i+'"',actorId===a.id&&chibiClip===item.i)).join('')):'';
      }).join('')).join(''):'')+
      (!draft&&scene.effects?.length?row('VFX',scene.effects.filter(e=>e.start<d).map(e=>clip(e.name,e.start,e.duration,'animation','data-scene-effect="'+escapeHTML(e.id)+'"')).join('')):'')+
      (scene.titles?.length?row('Titles',scene.titles.map(title=>clip(title.text,title.start,title.duration,
        'title',`data-${draft?'draft-title':'title-clip'}="${escapeHTML(title.id)}"`,selectedTitle()?.id===title.id&&tab==='Finish')).join('')):'')+
      playhead;
  }

  async function alignTake(blob, text, duration) {
    const result=await api('lip-sync?transcript='+encodeURIComponent(text),blob).then(r=>r.json());
    const cues=result.mouthCues.filter(c=>c.start<duration)
      .map(c=>({...c,end:Math.min(c.end,duration)}));
    return {cues,alignment:'rhubarb'};
  }

  async function readDialogueAudio(blob) {
    if(blob.size>21_000_000)throw new Error('Choose a take smaller than 21 MB.');
    const audio=await toData(blob);
    const buffer=await decode(audio);
    if(buffer.duration>120)throw new Error('Choose a take under two minutes.');
    return {audio,buffer};
  }

  function checkDialogueSlots(line,rack){
    if(rack&&!nativeRackAvailable())throw new Error('Open the native Mac app to apply the enabled voice rack.');
    if(line.takes.length+(rack?2:1)>12)throw new Error(rack
      ?'The rack requires two free take slots for the source and processed audio.'
      :'This dialogue line already has 12 takes.');
  }

  function checkBlockDuration(duration,limit){
    if(limit!==undefined&&duration>limit+.001){
      throw new Error('The take is longer than this block ('+duration.toFixed(2)+' s). Increase its duration and retry.');
    }
  }

  async function prepareDialogueTakes(blob,label,transcript,{rack,source,strict=false,blockLimit,bpm,start,voiceOnly=false}={}){
    const {audio,buffer}=await readDialogueAudio(blob);
    if(!rack)checkBlockDuration(buffer.duration,blockLimit);
    let timing={cues:voiceOnly?[]:amplitudeCues(buffer),alignment:'energy'};
    if(!voiceOnly&&caps.rhubarb&&/^audio\/(wav|wave|x-wav)$/.test(blob.type)){
      timing=await alignTake(blob,transcript,buffer.duration);
    }
    if(strict&&(timing.alignment!=='rhubarb'||!timing.cues.length)){
      throw new Error('Rhubarb returned no mouth shapes. Retry the line.');
    }
    const dry={id:id(),label:rack?label+' (source)':label,audio,duration:buffer.duration,...timing,
      ...(source?{source}:{})};
    if(!rack)return [dry];
    const wet=await makeRackTake(dry,buffer,rack,transcript,label+' (Voice FX)',{bpm,start});
    checkBlockDuration(wet.duration,blockLimit);
    return [dry,wet];
  }

  function appendDialogueTakes(line,takes){
    const active=takes[takes.length-1].id;
    readProject({...project,lines:project.lines.map(item=>item===line?{...line,takes:[...line.takes,...takes],active}:item)});
    line.takes.push(...takes);line.active=active;
  }

  async function newTake(line,blob,label,directed=null,rack=null){
    checkDialogueSlots(line,rack);
    const projectAtStart=project, text=line.text,actor=line.actor,bpm=project.bpm,start=line.start;
    const current=()=>project===projectAtStart&&!exporting&&!sequenceLoading&&project.lines.includes(line)
      &&line.text===text&&line.actor===actor&&(!rack?.grid?.enabled||(project.bpm===bpm&&line.start===start));
    const takes=await prepareDialogueTakes(blob,label,directed?.transcript??text,{rack,bpm,start,voiceOnly:project.actors.some(item=>item.id===actor&&item.voiceOnly)});
    if(!current())return false;
    const active=takes[takes.length-1];
    if(directed){active.pin=await pinTake(active,directed.graph,id());await rememberTake(active);}
    if(!current())return false;
    checkDialogueSlots(line,rack);
    appendDialogueTakes(line,takes);mark();redraw();return true;
  }

  async function fieldChanged(input) {
    if(exporting||sequenceLoading){drawPanel();return;}
    const {field:key}=input.dataset,v=input.value,a=selectedActor(),s=selectedShot(),line=selectedLine();
    const numeric=input.dataset.min!==undefined;
    const value=v.trim().replace(',','.');
    const parsed=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?Number(value):NaN;
    if(numeric&&!Number.isFinite(parsed)){drawPanel();throw new Error('Enter a valid number.');}
    const n=numeric?clamp(parsed,Number(input.dataset.min),Number(input.dataset.max)):Number(v);
    if(key.startsWith('film-set-')){
      const scene=project.filmScene;
      if(key==='film-set-select'){selectedFilmSetObject=v;drawPanel();return;}
      const o=scene?.filmObjects.find(x=>x.id===selectedFilmSetObject)??scene?.filmObjects[0];
      if(!o)return;
      if(key==='film-set-material'&&scene.filmMaterials.some(x=>x.id===v))o.material=v;
      else if(key.startsWith('film-set-pos-'))o.position[Number(key.slice(-1))]=n;
      else if(key.startsWith('film-set-size-'))o.size[Number(key.slice(-1))]=n;
      markProject();redraw();return;
    }
    if(key.startsWith('ident-')){
      const original=project,card=original.motionGraphics?.cards[0];if(card?.kind!=='guardian')return;
      const next={...card,choreography:{...card.choreography}};
      if(key==='ident-mode'){
        if(!['walk','kneel'].includes(v))return;
        next.poseMode=v;next.choreography=guardianChoreography(v,next.seconds);
      }
      else if(key==='ident-finish'){if(!['classic','regalia','pulse','strike'].includes(v))return;next.finish=v;}
      else if(key==='ident-heading')next.heading=v.trim();
      else if(key==='ident-gain'&&next.sound)next.sound={...next.sound,gain:n};
      else if(key==='ident-hall'){
        const f=input.files?.[0];if(!f)return;
        if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>2_900_000)throw Error('Choose a PNG, JPEG or WebP background under 2.9 MB.');
        next.hall=await toData(f);delete next.backdrop;
        if(project!==original||exporting||sequenceLoading||original.motionGraphics.cards[0]!==card)return;
      }
      else if(key==='ident-art'){
        const f=input.files?.[0];if(!f)return;
        if(next.poseMode!=='kneel')throw Error('Choose the orb-to-kneel performance for a new character.');
        if(f.type!=='image/png'||f.size>2_900_000)throw Error('Choose a transparent PNG under 2.9 MB.');
        const art=await toData(f),image=new Image();image.src=art;await image.decode();
        // Generic direct morph expects the canonical portrait aspect, not the old walking landmarks.
        if(image.width>4096||image.height>4096)throw Error('Choose a transparent PNG under 4096 pixels on each side.');
        const fitted=document.createElement('canvas');fitted.width=1199;fitted.height=1312;
        const ctx=fitted.getContext('2d'),scale=Math.min(1199/image.width,1312/image.height);
        ctx.drawImage(image,(1199-image.width*scale)/2,1312-image.height*scale,image.width*scale,image.height*scale);
        const pixels=ctx.getImageData(0,0,1199,1312).data;
        let visible=0,transparent=0;for(let i=3;i<pixels.length;i+=4){if(pixels[i]>127)visible++;if(pixels[i]<127)transparent++;}
        if(visible<100||transparent<100)throw Error('The character needs a visible silhouette and transparent background.');
        if(project!==original||exporting||sequenceLoading||original.motionGraphics.cards[0]!==card)return;
        next.art=fitted.toDataURL('image/png');
      }
      else if(key==='ident-excerpt'){
        const f=input.files?.[0];if(!f)return;
        const start=Number($('ident-source-start')?.value),rate=Number($('ident-source-speed')?.value)/100;
        const leadLift=Number($('ident-source-lift')?.value)/100,cinematic=$('ident-source-cinematic')?.checked??false;
        const cue=await importGuardianCue(f,{start,rate,seconds:next.seconds,leadLift,cinematic,impactAt:next.choreography.title});
        if(project!==original||exporting||sequenceLoading||original.motionGraphics.cards[0]!==card)return;
        next.sound={source:await toData(cue),gain:1,label:(f.name+' · '+start.toFixed(2)+'s / '+Math.round(rate*100)+'%').slice(0,180)};
        if(project!==original||exporting||sequenceLoading||original.motionGraphics.cards[0]!==card)return;
      }
      else if(key==='ident-audio'){
        const f=input.files?.[0];if(!f)return;
        if(f.size>5_900_000)throw Error('Choose a soundtrack under 5.9 MB.');
        next.sound={source:await toData(f),gain:.86,label:f.name.slice(0,180)};
        if(project!==original||exporting||original.motionGraphics.cards[0]!==card)return;
        await decode(next.sound.source);
        if(project!==original||exporting||original.motionGraphics.cards[0]!==card)return;
      }
      else if(key.startsWith('ident-time-'))next.choreography[key.slice(11)]=n;
      else if(['ident-plasma','ident-gel','ident-approach'].includes(key))next[key.slice(6)]=n;
      else return;
      const syncLost=next.sound?.label==='The Gate — Strike (8-second synchronized cue)'&&!strikeCueCompatible(next);
      if(syncLost)next.sound={...next.sound,label:'The Gate — Strike (timing changed; realign audio)'};
      const graphics={...original.motionGraphics,cards:[next]};
      try{readProject({...original,motionGraphics:graphics})}catch(error){drawPanel();throw error}
      if(key==='ident-mode'||key==='ident-finish'||key==='ident-hall'||key==='ident-art'){await loadMotionGraphics(graphics);if(project!==original||exporting||sequenceLoading||original.motionGraphics.cards[0]!==card)return;}
      stop();project.motionGraphics=graphics;mark();redraw();if(syncLost)status('Strike score timing changed; realign soundtrack.');return;
    }
    if(/^(set|prop|door|wall|divider)-/.test(key)){changeMeasuredSet(key,input);return;}
    if(['chunks-projectBackend','chunks-projectQuality','chunks-seconds'].includes(key)){
      if(key==='chunks-projectBackend')chunkConfig().backend=v;
      else if(key==='chunks-projectQuality')chunkConfig().quality=v;
      else if(Number.isFinite(n))chunkConfig().chunkSeconds=Math.round(n);
      mark();return;
    }
    if(key.startsWith('caption-style-')){
      const styleKey=key.slice(14);
      const value=input.type==='checkbox'?input.checked:input.type==='number'||numeric?Math.round(n):v;
      project.captionStyle={...project.captionStyle,[styleKey]:value};
      mark();renderFrame();return;
    }
    if(key==='caption-text'){
      const cue=currentNle();
      if(cue?.kind==='caption'){
        const caption=project.captions.find(item=>item.id===cue.id);
        caption.text=input.value;
        delete caption.words;
        mark();timeline();seek(displayFrame());
      }
      return;
    }
    if(key==='chunk-overlays'){
      const item=currentNle()?.item;
      if(item?.media){item.media={...item.media,overlaysEnabled:input.checked};mark();seek(displayFrame());}
      return;
    }
    if(key==='timeline-start'||key==='timeline-end'){
      editTimeline(key==='timeline-start'?'move':'right',Math.round(n));return;
    }
    if(key==='rack-line'){
      lineId=v;stop();jump(selectedLine().start);drawVoiceRack();return;
    }
    if(key==='rack-take'){
      stop();line.active=v||null;mark();redraw();return;
    }
    if(key.startsWith('track-'))return trackField(key,input,n);
    if(key.startsWith('sequence-')){sequenceField(key,input,n);return;}
    if(key.startsWith('director-')){directorField(key,input,n);return;}
    if(key.startsWith('3d-')){stage3DField(key,input,n);return;}
    if(key.startsWith('rigedit-'))return rigField(key,input,n);
    if(key.startsWith('utterance-')){
      if(key==='utterance-part'){utterancePart=n;utteranceMark=0;drawPanel();return;}
      if(key==='utterance-mark'){utteranceMark=n;drawPanel();return;}
      const speech=line.utterance?.segments.filter(segment=>segment.kind==='speech')??[];
      const event=speech[Math.min(utterancePart,speech.length-1)];
      const entry=event?.syllables[Math.min(utteranceMark,event.syllables.length-1)];
      if(!entry)return;
      entry[key.slice(10)]=n;
      entry.split='sequenced';
      mark();drawPanel();return;
    }
    if(key.startsWith('production-'))return productionEdit(key,input,n);
    if(key.startsWith('title-style-')){
      const title=selectedTitle();
      if(!title)return;
      const style=title.style??={...defaultTitleStyle};
      style[key.slice(12)]=input.type==='checkbox'?input.checked:numeric?n:v;
      stop();mark();redraw();return;
    }
    if(key.startsWith('queue-')){
      if(key==='queue-source'){renderSource=v;reviewStart=0;reviewEnd=null;}
      if(key==='queue-from')reviewStart=Math.round(n);
      if(key==='queue-to'){reviewEnd=Math.round(n);reviewStart=Math.min(reviewStart,reviewEnd-1);}
      if(key==='queue-height')exportHeight=n;
      if(key==='queue-rate')renderRate=v;
      if(key==='queue-angle')reviewAngle=n;
      if(key==='queue-slate')includeSlate=input.checked;
      if(key==='queue-hdr')includeHDR=input.checked;
      if(key==='queue-slateLabel')slateText=v;
      if(key==='queue-slateSeconds')slateSeconds=n;
      if(key==='queue-output'){
        renderOutput=v;
        if(v==='exr')reviewEnd=Math.min(renderSource==='sequence'?sequenceFrames(sequence.clips):renderSource==='scene'?timelineEnd(project):sceneFrames(project),reviewStart+Math.floor(120*fps/rateNumber(renderRate)));
      }
      drawPanel();return;
    }
    if(key==='effects-import'){const f=input.files?.[0];if(!f)return;if(f.size>25e6)throw Error('Effects recipe is too large.');const doc=JSON.parse(await f.text()),graphics=readEffectFile(doc);if((dirty||sequenceDirty)&&!confirm('Create a new effects scene and discard unsaved changes?'))return;const candidate=readProject({...blankProject({title:('Effects · '+graphics.cards[0].heading).slice(0,100)}),duration:doc.duration,emptyStage:true,motionGraphics:graphics});await showProject(candidate,{workspace:'Camera',cut:blankSequence()});mark();redraw();status('Editable effects recipe opened as a new scene');return;}
    if(key.startsWith('held-prop-')){
      if(key==='held-prop-select'){heldPropIndex=Number(v);drawPanel();return;}
      if(!a?.heldProps?.[heldPropIndex])return;
      const props=a.heldProps.map(p=>({...p})),prop=props[heldPropIndex],field=key.slice(10);prop[field]=['kind','bone'].includes(field)?v:n;
      if(field==='start')prop.duration=Math.min(prop.duration,Math.max(.01,project.duration-prop.start));
      const candidate={...project,actors:project.actors.map(v=>v.id===a.id?{...a,heldProps:props}:v)};readProject(candidate);stop();commitTimelineEdit(candidate);redraw();return;
    }
    if(key.startsWith('chibi-')){
      if(key==='chibi-import-motion'){const f=input.files?.[0],r=a?.chibiRig,current=project;if(!f||!r)return;if(f.size>2e6)throw Error('Motion file too large.');const doc=JSON.parse(await f.text());if(project!==current||a.chibiRig!==r||exporting)return;a.chibiRig=installMotion(r,doc);chibiMotion=doc.name;chibiLength=doc.animation.duration;stop();mark();redraw();return;}
      if(key==='chibi-matte'){chibiMatte=v;return;}
      if(key==='chibi-bone'){chibiBone=v;drawPanel();return;}
      if(key==='chibi-motion'){chibiMotion=v;chibiLength=a.chibiRig.animations[v].duration;drawPanel();return;}
      if(key==='chibi-length'){chibiLength=n;return;}
      if(key==='chibi-clip'){chibiClip=Number(v);drawPanel();return;}
      if(!a?.chibiRig)return;
      const next=JSON.parse(JSON.stringify(a.chibiRig)),bone=next.bones.find(b=>b.name===chibiBone),part=next.parts.find(p=>p.bone===chibiBone),t=Math.round(time()*fps)/fps;
      if(!bone)return;
      if(key==='chibi-layer-mode'){a.layerMode=v;stop();mark();redraw();return;}
      if(key.startsWith('chibi-blend-')){const clip=next.clips[chibiClip];if(!clip)return;const blend=clip.blend??={mode:'add',weight:1,in:0,out:0};const prop=key.slice(12);blend[prop]=prop==='mode'?v:n;}
      else if(key==='chibi-clip-start'||key==='chibi-clip-length'){
        const clip=next.clips[chibiClip];if(!clip)return;
        if(key==='chibi-clip-start'){clip.start=n;clip.duration=Math.min(clip.duration,project.duration-n);}
        else clip.duration=Math.min(n,Math.max(.01,project.duration-clip.start));
      }else if(key==='chibi-pivot-x')bone.pivot[0]=next.canvas.w*n/100;
      else if(key==='chibi-pivot-y')bone.pivot[1]=next.canvas.h*n/100;
      else if(key==='chibi-layer-depth'&&part)part.depth=n;
      else if(key==='chibi-layer-z'&&part)part.z=n;
      else if(['chibi-layer-x','chibi-layer-y','chibi-layer-w','chibi-layer-h'].includes(key)&&part)part[key.slice(12)]=n;
      else if(key==='chibi-rotate')setChibiKey(next,bone.name,'rotate',t,[n]);
      else if(key==='chibi-x'||key==='chibi-y'){
        const xy=sampleTrack(next.manual?.[bone.name]?.translate,t,[0,0]);xy[key==='chibi-x'?0:1]=n;setChibiKey(next,bone.name,'translate',t,xy);
      }else if(key==='chibi-sx'||key==='chibi-sy'){
        const sc=sampleTrack(next.manual?.[bone.name]?.scale,t,[1,1]);sc[key==='chibi-sx'?0:1]=n;setChibiKey(next,bone.name,'scale',t,sc);
      }
      validateChibiRig(next);a.chibiRig=next;stop();mark();redraw();return;
    }
    if(key.startsWith('artwork-')){artworkField(key,v,n);return;}
    if(key==='plan-scene'){outlineIndex=n;drawPlanInspector();return;}
    if(key==='actor'){actorId=v;drawPanel();seek(frame);return;}
    if(key==='rig'){rig=input.checked;seek(frame);return;}
    if(key==='shot'){shotId=v;jump(selectedShot().start);redraw();return;}
    if(key==='pose-time'){poseTimes.set(a,n);jump(n);redraw();return;}
    if(key==='title-choice'){titleId=v;jump(selectedTitle().start);redraw();return;}
    if(key==='line'){lineId=v;jump(selectedLine().start);redraw();return;}
    if(key==='procedural-recipe'||key==='procedural-seed'){
      if(key==='procedural-recipe')proceduralRecipe=v;
      else proceduralSeed=Math.round(n);
      drawPanel();return;
    }
    if(key==='narrator-voice'){
      const speaker=project.actors.find(actor=>actor.id===line?.actor);
      if(speaker?.voiceOnly&&['warm','deep'].includes(v)){speaker.voice=v;mark();}
      return;
    }
    if(key==='scene-project-title'||key==='scene-label'){
      if(!v.trim()){drawPanel();throw new Error('Enter a name.');}
      project[key==='scene-label'?'scene':'title']=v.trim();
    } else if(key==='scene-length'){
      const duration=Math.round(n*fps)/fps;
      if(project.shots.some(shot=>shot.start>=duration)||project.lines.some(line=>line.start>=duration)){
        drawPanel();throw new Error('Move cuts or dialogue before shortening the scene.');
      }
      try{readProject({...project,duration});}
      catch(error){drawPanel();throw error;}
      project.duration=duration;
    } else if(key==='show-chair')project.showChair=input.checked;
    else if(key==='character-type'){if(v)a.characterType=v;else delete a.characterType;}
    else if(key==='character-name'){
      if(!v.trim()){drawPanel();throw new Error('Enter a character name.');}
      a.name=v.trim();
    } else if(key==='character-voice')a.voice=v;
    else if(key.startsWith('mouth-')){
      delete a.lipMarks;
      if(key==='mouth-width')a.mouthWidth=n/100;
      else a.mouth[key==='mouth-x'?0:1]=n/100;
      rig=true;
    } else if(key==='art') {
      const f=input.files[0]; if(!f)return;
      const source=project, revision=projectRevision, art=await portraitFile(f);
      if(exporting||source!==project||revision!==projectRevision)return;
      const next=await importPortrait(art,source,revision);
      if(next&&source===project&&revision===projectRevision)await replaceCharacterPortrait(a,next,source,revision);
      return;
    } else if(key==='audio') {
      const f=input.files[0];
      if(f)await newTake(line,f,'Recording '+(line.takes.length+1));
      return;
    } else if(key==='voice-preset') {
      setPocketPreset(project.actors.find(actor=>actor.id===line.actor),v);
    } else if(key==='reference') {
      const f=input.files[0];
      if(f)await loadVoiceReference(project,line.actor,f);
      return;
    } else if(key==='score-notes') {
      const notes=v.trim()?v.trim().split(/[ ,\n]+/).map(Number):[];
      if(![0,16].includes(notes.length)||notes.some(n=>!Number.isInteger(n)||n<24||n>96)){
        drawPanel();throw new Error('Enter 16 note numbers from 24 through 96.');
      }
      project.scoreNotes=notes;
    } else if(key==='lens-profile') {
      if(!v){drawPanel();return;}
      const [focal,squeeze]=v.split(':').map(Number);
      Object.assign(s,{focal,squeeze});
    } else if(key.startsWith('focus-')){
      const setting=key.slice(6);
      if(setting==='enabled'){
        if(input.checked){
          const from=project.actors.find(a=>a.id===s.target)?.id ?? project.actors[0]?.id ?? '';
          const to=project.actors.find(a=>a.id!==from)?.id ?? '';
          s.focus={from,to,start:0,duration:1.5,strength:65};
        } else delete s.focus;
      } else s.focus[setting]=['from','to'].includes(setting)?v:n;
    } else if(key.startsWith('light-')){
      const setting=key.slice(6), lighting=s.lighting ??= {cast:{}};
      const previous=Object.prototype.hasOwnProperty.call(lighting.cast,a.id)?lighting.cast[a.id]:neutralLight;
      lighting.cast={...lighting.cast,[a.id]:{...previous,[setting]:['side','color'].includes(setting)?v:n}};
    } else if(key.startsWith('practical-')){
      const setting=key.slice(10), lighting=s.lighting ??= {cast:{}};
      if(setting==='enabled'){
        if(input.checked)lighting.practical={...standardPractical};
        else delete lighting.practical;
      } else lighting.practical[setting]=setting==='color'?v:n;
    } else if(key==='camera-gate')s.gate=v;
    else if(key==='shot-name'){
      if(!v.trim()){drawPanel();throw new Error('Enter a shot name.');}
      s.name=v.trim();
    } else if(key.startsWith('title-')) {
      const title=selectedTitle();
      if(key==='title-headline'){
        if(!v.trim()){drawPanel();throw new Error('Enter a lower third headline.');}
        title.text=v.trim();
      } else if(key==='title-detail')title.detail=v.trim();
      else if(key==='title-start'){
        title.start=n;
        title.duration=Math.min(title.duration,project.duration-n);
        jump(n);
      } else title.duration=n;
    } else if(key==='focal'||key==='target'||key==='cut') {
      if(key==='cut'&&project.timelineEdited&&!s.timelineHidden){
        editTimeline('move',Math.round(n*fps),timelineClips(project).find(c=>c.kind==='picture'&&c.id===s.id));return;
      }
      if(key==='cut'&&s.start===0&&n!==0){drawPanel();throw new Error('The opening shot starts at zero. Add another cut at the playhead.');}
      if(key==='cut'&&project.shots.some(x=>x!==s&&x.start===n)){drawPanel();throw new Error('A cut already starts at that time.');}
      if(key==='cut'){s.start=n;jump(n);} else s[key]=key==='focal'?n:v;
    } else if(key==='camera-move')s.move=v;
    else if(['frameX','frameY','moveAmount','squeeze'].includes(key))s[key]=n;
    else if(key.startsWith('weather-')) {
      const weather=project.weather ??= {kind:'clear',intensity:50,wind:15};
      weather[key.slice(8)]=key==='weather-kind'?v:n;
    } else if(key==='ground-surface') {
      const pan=(640-cameraView(project,time()).x)/3;
      if(v!=='room'&&project.chair.attachment&&project.chair.attachment.target!=='floor')attachChair(project,'floor',pan);
      project.ground={surface:v};delete project.emptyStage;
    } else if(key==='ground-color')project.ground.color=v;
    else if(key==='road-width')project.ground.roadWidth=n;
    else if(key==='style'||key==='finish')project.chair[key]=v;
    else if(key==='chair-anchor')attachChair(project,v,(640-cameraView(project,time()).x)/3);
    else if(key==='chair-offsetX'||key==='chair-offsetDepth')project.chair.attachment[key.slice(6)]=n;
    else if(key.startsWith('chair-'))project.chair[key.slice(6)]=n;
    else if(key.startsWith('planter-')) {
      project.planter ??= {x:setAnchors.planter.x, depth:setAnchors.planter.depth};
      project.planter[key.slice(8)]=n;
    } else if(key.startsWith('actor-')||key==='headAngle') {
      const pose=selectedPose(a);
      const container=pose??(key==='headAngle'?a.rig:a);
      container[key==='headAngle'?key:key.slice(6)]=n;
      if(pose)jump(pose.time);
    }
    else if(/^(left|right)-[xy]$/.test(key)) {
      const [side,axis]=key.split('-');a.rig[side].wrist[axis==='x'?0:1]=n;
    } else if(['height','shoulderWidth','upperArm','forearm'].includes(key))a.rig[key]=n;
    else if(key==='take')line.active=v||null;
    else if(key==='lip-offset')activeTake(line).lipOffset=n;
    else if(key==='speaker')line.actor=v;
    else if(key==='line-text'){if(!v.trim()){drawPanel();throw new Error('Enter dialogue before saving the line.');}line.text=v.trim();}
    else if(key==='line-start'){
      const clip=timelineClips(project).find(item=>item.kind==='voice'&&item.id===line.id);
      if(clip&&project.timelineEdited){editTimeline('move',Math.round(n*fps),clip);return;}
      line.start=n;
    }
    else if(key==='line-level')line.level=n/100;
    else if(['delivery','reaction'].includes(key))line[key]=v;
    else if(key==='music')project.music=input.checked;
    else if(['bpm','musicGain'].includes(key))project[key]=n;
    stop();mark();redraw();
  }

  async function playBeat() {
    if(beatPlaying){stop();return;}
    stop();
    const attempt=playbackAttempt, duration=240/project.bpm;
    const scorePattern={...(project.scorePattern ?? emptyPattern()),skipBars:[]};
    const start=await preparePlayback({...project,duration,music:true,scoreClips:undefined,musicSession:undefined,scorePattern,scoreNotes:[],lines:[]},{loop:true});
    if(playbackAttempt!==attempt || exporting || tab!=='Music')return;
    player=start(0);beatPlaying=true;publishIntelligenceActivity();
    const beatButton=$('panel').querySelector('[data-action="play-beat"]');if(beatButton)beatButton.textContent='Stop beat';
    let previous=-1;
    const tick=now=>{
      if(!beatPlaying || playbackAttempt!==attempt)return;
      const step=Math.floor(player.time(now)/duration*16)%16;
      if(step!==previous) {
        $('score-workspace').querySelectorAll('[data-beat-step]').forEach(cell=>
          cell.classList.toggle('current-step',Number(cell.dataset.beatStep)===step));
        previous=step;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  let cloudWorkspace, universityWorkspace, ventureWorkspace;

  async function captureUniversityShot(withPreview) {
    const source=monitorSource();
    const clip=source&&pictureAt(source.scene,source.time);
    if(!clip)throw new Error('Place the playhead inside a Picture clip, then capture again.');
    const frame=Math.round(source.time*fps), height=exportHeight;
    const scene=source.scene;
    const metadata={measuredSet:scene.measuredSet,bpm:scene.bpm,videoRender:scene.videoRender};
    const prop=scene===project?selectedProp():scene.measuredSet?.props[0];
    const bible=activeBible(scene);
    const lens=clip.item.focal;
    const palette=[...new Set(Object.values(bible?.style??{}).filter(value=>typeof value==='string')
      .flatMap(value=>value.match(/#[a-f0-9]{6}\b/gi)??[]))].slice(0,5);
    const cast=scene.actors.filter(actor=>['both','set'].includes(clip.item.target)||actor.id===clip.item.target);
    const shape=bible?.style.aspect??'16:9';
    const reference={name:bible?.name??scene.show,palette,
      camera:[clip.item.name,Number.isFinite(lens)?lens+' mm':'',shape].filter(Boolean).join(' · '),
      cast:cast.map(actor=>bibleForActor(scene,actor.id)?.identity.name||actor.name).slice(0,4)};
    const snapshot={scene:JSON.parse(JSON.stringify(metadata)),clip:{start:clip.start,length:clip.length,
      inFrame:clip.inFrame,sourceLength:clip.sourceLength},frame,fps,height,prop:prop?{...prop}:null,
      aspect:seriesAspect(scene),label:clip.item.name,reference};
    if(!withPreview)return snapshot;
    const preview=document.createElement('canvas');
    preview.width=480;preview.height=270;
    const media=renderMediaAt(clip,source.time);
    if(media){
      const painter=chunkExportPainter();
      try{await painter.draw(preview,media);}
      finally{painter.dispose();}
    }else stage(preview,scene,source.time);
    return {...snapshot,preview};
  }
  async function saveStudioProject({recovery=false,portable=false}={}){
    if(lomProject&&!recovery&&!portable){const record=await lomProject.flush(true);status('Saved locally · revision '+record.revision);return true;}
    const scene=project, revision=projectRevision;
    readProject(scene);
    const file=new Blob([JSON.stringify(scene)],{type:'application/json'});
    if(file.size>96_000_000)throw new Error('Project exceeds the 96 MB save limit.');
    const saved=await download(file,cleanName(starterOutputTitle(scene))+(recovery?'-Recovery':'')+'.ltkstudio');
    if(saved){
      if(!recovery&&project===scene&&revision===projectRevision)dirty=false;
      status(recovery?'Recovery copy saved':'Project save ready');
    }
    return saved;
  }

  async function ventureBible(){
    const profile=activeBible(project);
    if(!profile?.locked||!profile.characters.length||
       profile.characters.some(character=>!character.locked||!character.identity.name.trim()))
      throw new Error('Lock the active Series Visual Bible and every named Character Bible entry first.');
    const packageData=JSON.stringify(portableBible(project.seriesBibles,profile));
    const bytes=new TextEncoder().encode(packageData);
    if(bytes.length>70*1024*1024)throw new Error('Keep the show package under 70 MB.');
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return {sha256:Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join(''),
      file:new Blob([bytes],{type:'application/json'}),name:cleanName(profile.name)+'.ltkshow'};
  }

  let meshWorkspace;
  async function action(key,details=null) {
    if(key.startsWith('film-')){
      if(!caps.lom||exporting||sequenceLoading)return;
      if(key==='film-human'){
        const panel=$('panel'),value=(key,fallback)=>panel.querySelector('[data-character-'+key+']')?.value??fallback;
        const age=Number(value('age','1')),design={face:value('face','rounded'),hair:value('hair','coils'),complexion:value('complexion','warm'),wardrobe:value('wardrobe','indigo')};
        status('Building anatomical geometry, fitted hair, eyes and surface materials locally…');
        const reply=await lomSend({action:'filmBuildHuman',age,design});
        const obj=reply.object;obj.id=id();obj.filmCloth=reply.cloth;
        await loadStageTextures({objects:[obj]});
        addObject3D(obj);switchTab('3D');return;
      }
      if(!project.stage3d?.objects.length)throw Error('Create a 3D stage first.');
      if(!project.filmScene?.stageBinding){
        await lomProject.flush(true);
        const r=await lomSend({action:'filmBindStage',project:lomProject.record.id,revision:lomProject.record.revision,shot:selectedShot().id});
        // The projection points to the SAME stage object data (no imported movie).
        await lomProject.bind(readProject(r.document),r.project);project=readProject(r.document);redraw();
      }
      const obj=selectedObject3D();
      if(key==='film-veranda'||key==='film-portrait'){
        const scene=project.filmScene;
        if(scene.filmObjects.some(o=>o.id!=='floor')&&!confirm('Replace the current film set? Your previous LOM revision will be kept.'))return;
        await lomProject.flush(true);
        const r=await lomSend({action:'filmSetLibrary',project:lomProject.record.id,revision:lomProject.record.revision,set:{template:key==='film-portrait'?'portrait-studio':'veranda-sunrise',shot:selectedShot().id,replace:true,object:obj?.id}});
        await lomProject.bind(readProject(r.document),r.project);project=readProject(r.document);redraw();
        status(key==='film-portrait'?'Editable portrait stage created':'Editable sunrise veranda set created');return;
      }
      if(key==='film-blend'){
        if(!obj?.rig?.clips||obj.rig.clips.length<2)throw Error('Create or import two motion clips first.');
        obj.filmBlend={clip:((obj.clip??-1)+1)%obj.rig.clips.length,keys:[{time:0,value:0},{time:project.duration,value:1}]};
        markProject();redraw();return;
      }
      if(key.startsWith('film-emotion-')){
        if(!obj?.rig)throw Error('Select a rigged character.');
        const presets={
          concern:{'eyebrows-left-inner-up':.43,'eyebrows-right-inner-up':.37,'eyebrows-left-down':.17,'eyebrows-right-down':.2,'mouth-compression':.32,'mouth-depression':.15,'eye-left-slit':.13,'eye-right-slit':.16},
          relief:{'eyebrows-left-inner-up':.12,'eyebrows-right-inner-up':.10,'eye-left-slit':.28,'eye-right-slit':.3,'mouth-corner-puller':.38,'mouth-open':.07},
          smile:{'mouth-corner-puller':.58,'mouth-elevation':.17,'eye-left-slit':.2,'eye-right-slit':.24}
        };
        const mood=presets[key.slice('film-emotion-'.length)];if(!mood)return;
        const names=new Set(obj.rig.parts.flatMap(p=>(p.morphs??[]).map(m=>m.name)));
        obj.morphWeights??={};obj.filmExpressions??={};const t=time();
        const expressionNames=new Set(Object.values(presets).flatMap(Object.keys));
        for(const name of expressionNames){
          if(!names.has(name))continue;
          const value=mood[name]??0,keys=(obj.filmExpressions[name]??[]).filter(k=>Math.abs(k.time-t)>1e-6);
          obj.morphWeights[name]=value;keys.push({time:t,value});obj.filmExpressions[name]=keys.sort((a,b)=>a.time-b.time);
        }
        markProject();redraw();return;
      }
      if(key==='film-expression'){
        if(!obj?.rig)throw Error('Select a character.');
        const values=Object.entries(obj.morphWeights??{});
        if(!values.length)throw Error('Set a facial morph in the character inspector first.');
        const t=time(),expressions=obj.filmExpressions??={};
        for(const [name,value] of values){
          const keys=(expressions[name]??[]).filter(k=>Math.abs(k.time-t)>1e-6);
          keys.push({time:t,value});expressions[name]=keys.sort((a,b)=>a.time-b.time);
        }
        markProject();redraw();return;
      }
      if(key==='film-contact'){
        if(!obj?.rig)throw Error('Select an anatomical character first.');
        status('Solving synchronized hand and foot contacts…');
        await lomProject.flush(true);
        const r=await lomSend({action:'filmContactBake',project:lomProject.record.id,revision:lomProject.record.revision,object:obj.id,contact:null});
        const receipt=r.document.stage3d.objects.find(o=>o.id===obj.id).filmContact.receipt;
        await lomProject.bind(readProject(r.document),r.project);project=readProject(r.document);redraw();
        status('Contact bake complete · maximum error '+(receipt.maxErrorMetres*100).toFixed(2)+' cm. Original motion retained.');
        return;
      }
      if(key==='film-cloth'){
        if(!obj?.rig)throw Error('Select a rig and its garment surface in Mesh and skeleton.');
        const part=Math.min(rigState(obj).part,obj.rig.parts.length-1),mesh=obj.rig.parts[part];
        if(mesh.surfaceGroup?.includes('+'))throw Error('Choose a separate garment. A joined garment needs a group-wide cloth solve to preserve its seam.');
        if(mesh.points.length>2000)throw Error('Choose a separate garment with up to 2,000 vertices.');
        const ys=mesh.points.map(p=>p[1]),top=Math.max(...ys),bottom=Math.min(...ys);
        const pins=ys.map((y,i)=>[y,i]).filter(([y])=>y>=top-(top-bottom)*.08).map(([,i])=>i);
        if(!pins.length||pins.length===mesh.points.length)throw Error('Choose a garment that has a distinct top edge.');
        const draft={...obj,filmCloth:{solver:"pbd",part,pins,mass:.18,stiffness:40,colliders:[]}};
        validateStage3D({...project.stage3d,objects:project.stage3d.objects.map(o=>o===obj?draft:o)},project.duration);
        Object.assign(obj,draft);mark();redraw();return;
      }
      if(key==='film-uncloth'){if(obj)delete obj.filmCloth;mark();redraw();return;}
      if(key==='film-engine'){
        const provider=prompt('Local renderer: cycles (standalone), mitsuba (native), or cycles-host (optional legacy host)',project.filmScene.renderer??'mitsuba');
        if(provider===null)return;
        if(!['mitsuba','cycles-host','cycles'].includes(provider))throw Error('Choose cycles, mitsuba or cycles-host.');
        project.filmScene.renderer=provider;markProject();redraw();return;
      }
      if(key==='film-haze'){
        const value=prompt('Atmospheric density (0 = off, 0.03 = light haze, 0.12 = mist)','0.03');
        if(value===null)return;
        const density=Number(value);
        if(!Number.isFinite(density)||density<0||density>2)throw Error('Enter density from 0 to 2.');
        const sparse=confirm('Use an editable sparse OpenVDB mist field? Cancel uses the native homogeneous medium.');
        project.filmScene.filmAtmosphere={...(sparse?{field:{seed:37,resolution:48,variation:.72}}:{}),id:'atmosphere',center:[0,2,0],size:[18,4,18],color:[.8,.87,1],density,anisotropy:.2};
        markProject();redraw();return;
      }
      if(!['film-render','film-still','film-draft'].includes(key))return;
      const mode=key==='film-still'?'still':'clip';
      if(project.shots.length!==1)throw Error('Native cinematic export currently accepts a single-shot scene; split multi-shot productions into separate scene revisions.');
      if(project.lines.length||project.scoreClips?.length||project.music)throw Error('Native cinematic export does not yet mix editable dialogue or score tracks. Use the standard export for these productions.');
      stop();exporting=true;canceled=false;$('export').disabled=true;$('cancel').hidden=false;
      let job;
      try{
        project.filmScene.shot=selectedShot().id;markProject();await lomProject.flush(true);
        job=await lomSend({action:'filmStart',project:lomProject.record.id,revision:lomProject.record.revision,mode,quality:key==='film-draft'?'draft':'review'});
        while(job.status==='rendering'){
          status('Local cinematic render · '+(job.progress?.frame??0)+' / '+(job.progress?.frames??'…')+' frames');
          if(canceled){await lomSend({action:'filmCancel',job:job.job});throw Error('Render cancelled.');}
          await new Promise(r=>setTimeout(r,800));
          job=await lomSend({action:'filmJob',job:job.job});
        }
        if(job.status!=='completed')throw Error(job.error??'Native render '+job.status);
        const file=mode==='clip'?'master.mp4':'preview.png',r=await lomSend({action:'filmArtifact',job:job.job,file});
        const blob=new Blob([Uint8Array.from(atob(r.data),c=>c.charCodeAt(0))],{type:r.mime});
        await download(blob,cleanName(project.title)+'-Cinematic.'+(mode==='clip'?'mp4':'png'));
        status('Cinematic render completed · revision '+job.revision);
      }finally{exporting=false;$('export').disabled=false;$('cancel').hidden=true;}
      return;
    }

    if(key==='scene-effects-workshop'){openEffectsWorkshop();return;}
    if(['mesh-new','mesh-edit','mesh-duplicate','head-new','nose-new','head-duplicate','head-bake'].includes(key)){
      if(key==='head-new'){
        addObject3D({...newObject3D('mesh',id(),'Head'),topology:buildHead(),width:1,height:1,depth:1,color:'#89959b'});
        switchTab('3D');
      }else if(key==='nose-new'){
        addObject3D({...newObject3D('mesh',id(),'Nose'),topology:buildNose(),width:1,height:1,depth:1,color:'#a6a6a6',roughness:1});
        switchTab('3D');
      }else if(['mesh-duplicate','head-duplicate','head-bake'].includes(key)){
        const source=selectedObject3D();
        if(!source?.topology||(key==='head-duplicate'&&!source.topology.head)||
          (key==='head-bake'&&!source.topology.head&&!source.topology.nose))throw new Error('Select a compatible model in the 3D Stage.');
        const baked=key==='head-bake';
        const topology=baked?copyHeadMesh(source.topology):JSON.parse(JSON.stringify(source.topology));
        if(baked){delete topology.nose;delete topology.noseInlets;}
        addObject3D({...source,id:id(),name:source.name.slice(0,88)+(baked?' mesh':' copy'),topology});
        switchTab('3D');
      }else if(key==='mesh-new'){
        addObject3D({...newObject3D('mesh',id(),'Modeling mesh'),topology:emptyMesh(),width:1,height:1,depth:1});
        switchTab('3D');
      }
      const model=selectedObject3D();
      if(!model?.topology)throw new Error('Select a modeling mesh in the 3D Stage.');
      const stage=project.stage3d;
      stop();
      meshWorkspace??=(await import('./mesh-editor.mjs')).mountMeshEditor($('mesh-workspace'));
      meshWorkspace.open(model,(topology, committed)=>{
        // Check the scene triangle budget before replacing the mesh.
        if(stage!==project.stage3d||!stage.objects.includes(model))throw new Error('Reopen the mesh from the current scene.');
        validateStage3D({...stage,objects:stage.objects.map(object=>object===model?{...model,topology}:object)},project.duration);
        model.topology=topology;
        if(committed)mark();
      },renderFrame);
      renderFrame();
      return;
    }
    if(key==='university'){
      stop();
      ventureWorkspace??=await import('./university-incubator.mjs').then(({mountIncubator})=>mountIncubator(
        $('university-incubator'),{request:async(name,data={})=>(await api('incubator/'+name,JSON.stringify(data))).json(),
          go:(name,payload)=>{
            if(name==='bible'||name==='storyboard'||name==='camera'){
              switchTab({bible:'Bible',storyboard:'Storyboard',camera:'Camera'}[name]);
            }else return action(name==='labs'?'university-labs':name,payload);
          }, bible:ventureBible,saveProject:saveStudioProject,
          render:async(onSave)=>{
            if(sequencing())throw new Error('Open the venture scene timeline before exporting its render pass.');
            return exportCut(null,onSave);
          },download}));
      ventureWorkspace.open();
      return;
    }
    if(key==='university-labs'){
      stop();
      universityWorkspace??=await import('./university-workspace.mjs').then(({mountUniversity})=>mountUniversity(
        $('university-workspace'),{request:async(name,data={})=>(await api('university/'+name,JSON.stringify(data))).json(),
          capture:captureUniversityShot,download,workshop:async close=>{
            const {openTools}=await import('./tool-workshop.mjs');
            const home=await labelRequest({action:'toolHome'});
            let revision=home.revision;
            const call=async(action,options={})=>{
              const response=await labelRequest({action,workspace:'university',revision,...options});
              if(response.revision)revision=response.revision;
              return response;
            };
            openTools({host:document.body,film:home.film,call,add:addChibi,close,guide:await call('toolGuide')});
          }}));
      universityWorkspace.open();
      return;
    }
    if(key==='cloud-workspaces'||key==='business-workspace'){
      cloudWorkspace??=await import('./lightek-cloud.mjs').then(({mountLightekCloud})=>mountLightekCloud($('cloud-workspaces'),{
        activeProject:()=>project.title,
        busy:async()=>playing||exporting||queueRunning||chunkBusy||Boolean((await chunkRequest('busy',{})).busy),
        frameFile:async()=>{
          const source=monitorSource();
          if(!source)throw new Error('Select a Studio frame first.');
          const clip=source.scene.timelineEdited?pictureAt(source.scene,source.time):null;
          const media=renderMediaAt(clip,source.time);
          const frame=document.createElement('canvas');
          frame.width=960;frame.height=540;
          if(media){
            const painter=chunkExportPainter();
            try{
              await painter.draw(frame,media);
              applyRenderedOverlays(frame,media);renderDeliveryOverlay(frame,source.scene,source.time);
            }finally{painter.dispose();}
          }else stage(frame,source.scene,source.time);
          const blob=await new Promise(resolve=>frame.toBlob(resolve,'image/png'));
          if(!blob)throw new Error('This frame could not be prepared.');
          return download(blob,cleanName(project.title)+'-Frame.png');
        }
      }));
      cloudWorkspace.open(details,{business:key==='business-workspace'});return;
    }
    if(key.startsWith('bible-')){if(!exporting&&!sequenceLoading)await bibleAction(key.slice(6));return;}
    if(key.startsWith('timeline-')){
      if(exporting||sequenceLoading||sequencing()||directing())return;
      if(key==='timeline-add-caption'){captionAction('add');return;}
      if(key==='timeline-add-music'){addScoreClip();return;}
      if(key==='timeline-add-picture'||key==='timeline-add-voice'){
        const picture=key==='timeline-add-picture';
        switchTab(picture?'Camera':'Voice');
        await action(picture?'add-cut':'add-line');
        selectNle(picture?'picture':'voice',picture?shotId:lineId,false);
        return;
      }
      editTimeline(key.slice(9),frame);return;
    }
    if(exporting||sequenceLoading)return;
    if(key.startsWith('caption-'))return captionAction(key.slice(8));
    if(key==='effects-save'){const doc=effectFile(project.motionGraphics,project.duration);await download(new Blob([JSON.stringify(doc)],{type:'application/json'}),cleanName()+'-Effects.ltkvfx');return;}
    if(key==='ident-compose-backdrop'){
      const original=project,revision=projectRevision,card=project.motionGraphics?.cards[0];
      if(card?.kind!=='guardian')return;
      await editGuardianBackdrop(card,{toData,onApply:async backdrop=>{
        const same=()=>project===original&&projectRevision===revision&&!exporting&&!sequenceLoading&&original.motionGraphics.cards[0]===card;
        if(!same())throw Error('The opening was changed. Reopen the background editor.');
        const next={...card,backdrop},graphics={...original.motionGraphics,cards:[next]};
        readProject({...original,motionGraphics:graphics});await loadMotionGraphics(graphics);
        if(!same())throw Error('The opening was changed. Reopen the background editor.');
        stop();project.motionGraphics=graphics;mark();redraw();status('Editable background layers applied');
      }});return;
    }
    if(key==='ident-approved'){
      if((dirty||sequenceDirty)&&!confirm('Open a copy of the approved ident and discard unsaved changes?'))return;
      const current=project,revision=projectRevision,doc=await approvedIdent();
      if(project!==current||projectRevision!==revision||exporting||sequenceLoading)return;
      await showProject(doc,{workspace:'Camera',cut:blankSequence()});mark();status('Approved ident opened as an editable copy');return;
    }
    if(key==='ident-create'){
      if((dirty||sequenceDirty)&&!confirm('Start a Gatekeeper opening and discard unsaved changes?'))return;
      const current=project,revision=projectRevision;
      const read=async url=>{const r=await fetch(url);if(!r.ok)throw Error('Opening production asset is unavailable.');return toData(await r.blob())};
      const [hall,art]=await Promise.all([read('assets/production/gatekeeper-chamber.jpg'),read('assets/gatekeeper.png')]);
      if(project!==current||projectRevision!==revision||exporting||sequenceLoading)return;
      const card=guardianTemplate(hall,art,'kneel'),next=readProject({...blankProject({title:'Lightek opening',show:'Lightek Originals'}),duration:card.seconds,scene:'Gatekeeper opening',sequenceRole:{role:'opening',revision:id()},motionGraphics:{version:1,aspect:'9:16',cards:[card]}});
      await showProject(next,{workspace:'Camera',cut:blankSequence()});mark();redraw();status('Opening ready · add your own soundtrack');return;
    }
    if(key==='ident-strike-score'){
      const original=project,revision=projectRevision,card=project.motionGraphics?.cards[0];
      if(!strikeCueCompatible(card))throw Error('Use the default eight-second Cinematic strike cues to attach this synchronized soundtrack.');
      const r=await fetch('assets/production/gatekeeper-strike-score.mp3');if(!r.ok)throw Error('The local strike score asset is unavailable.');
      const source=(await toData(await r.blob())).replace(/^data:[^;]+;/,'data:audio/mpeg;');
      await decode(source);
      if(project!==original||projectRevision!==revision||exporting||sequenceLoading||project.motionGraphics.cards[0]!==card)return;
      const next={...card,sound:{source,gain:1,label:'The Gate — Strike (8-second synchronized cue)'}};
      const graphics={...project.motionGraphics,cards:[next]};readProject({...project,motionGraphics:graphics});
      stop();project.motionGraphics=graphics;mark();redraw();status('Synchronized strike score attached');return;
    }
    if(key==='ident-remove-sound'){
      const card=project.motionGraphics?.cards[0];if(card?.kind!=='guardian')return;
      const next={...card};delete next.sound;stop();project.motionGraphics={...project.motionGraphics,cards:[next]};mark();redraw();return;
    }
    if(key==='local-dependency-setup')return setup.open();
    if(key==='blender-setup')return blenderInstaller.open();
    if(key.startsWith('rack-')&&key!=='rack-focus')return voiceRackAction(key);
    if(key.startsWith('utterance-'))return dialogueAction(key);
    if(key.startsWith('rigedit-'))return rigAction(key);
    if(key.startsWith('set-'))return setAction(key);
    if(key.startsWith('track-'))return trackAction(key);
    if(key.startsWith('sequence-'))return sequenceAction(key);
    if(key.startsWith('director-'))return directorAction(key);
    if(key==='character-workshop')return openCharacterTools();
    if(key.startsWith('character-'))return characterAction(key);
    if(key.startsWith('artwork-'))return artworkAction(key);
    if(key.startsWith('3d-'))return stage3DAction(key);
    if(key.startsWith('queue-'))return queueAction(key);
    if(key==='procedural-generate'){
      if(project.measuredSet&&!confirm('Replace the current measured set?'))return;
      const generated=generateSet(proceduralRecipe,proceduralSeed);
      delete project.emptyStage;
      delete project.measuredSet;
      delete project.ground;
      project.showChair=false;
      delete project.chair.attachment;
      Object.assign(project,generated,{procedural:{recipe:proceduralRecipe,seed:proceduralSeed}});
      stop();mark();redraw();status('Editable set generated');return;
    }
    if(key==='stage-ground'){
      project.ground={surface:'grass'};delete project.emptyStage;
      stop();mark();redraw();return;
    }
    const line=selectedLine();
    if(key==='clear-reference'&&line){
      references.delete(line.actor);drawPanel();return;
    }
    if(key==='voice-native-phoneme'){
      requireLine(line?.text);if(!project.actors.some(a=>a.id===line.actor))throw Error('Assign a cast member first.');
      checkDialogueSlots(line,null);
      const current=project,revision=projectRevision,frames=Math.min(720,Math.floor((project.duration-line.start)*24)),text=line.text;
      if(frames<24)throw Error('Allow at least one second on the timeline for a native take.');
      const trigger=$('panel').querySelector('[data-action=voice-native-phoneme]');trigger.disabled=true;
      status('Synthesizing native dialogue and phoneme timing…');
      try{
        const take=await api('voice/native-phoneme',JSON.stringify({text,frames})).then(r=>r.json());
        if(project!==current||projectRevision!==revision||exporting||sequenceLoading)return;
        if(take.source!=='lmmi-native-phoneme'||take.alignment!=='local-phoneme-timing'||!take.cues?.length)throw Error('Native provider did not return phoneme timing.');
        const candidate={...current,lines:current.lines.map(l=>l===line?{...l,takes:[...l.takes,take],active:take.id}:l)};
        readProject(candidate);stop();commitTimelineEdit(candidate);redraw();status('Native dry take ready · generated phoneme timing');
      }finally{trigger.disabled=false;}
      return;
    }
    if(key==='voice') {
      requireLine(line?.text);
      const actor=project.actors.find(a=>a.id===line.actor);
      if(!actor)throw Error('Assign a cast member first.');
      const voice=voiceSource(actor),rack=automaticRack(line,voice),text=line.text,profile=activeBible(project)?.id;
      checkDialogueSlots(line,rack);
      const trigger=$('panel').querySelector('[data-action=voice]');trigger.disabled=true;
      status('Generating a local dialogue take…');
      try {
        const response=await api('voice',JSON.stringify({text,...voice}));
        const blob=await response.blob();
        if(!project.lines.includes(line)||text!==line.text||actor.id!==line.actor||activeBible(project)?.id!==profile)return;
        if(await newTake(line,blob,'Local take '+(line.takes.length+1),null,rack))status('Take ready · save project to keep it');
      } finally {trigger.disabled=false;}
    } else if(key==='align') {
      const take=activeTake(line);
      if(!take)return;
      const trigger=$('panel').querySelector('[data-action=align]');trigger.disabled=true;
      try {
        status('Aligning dialogue to the script…');
        const blob=await fetch(take.audio).then(response=>response.blob());
        if(!/^audio\/(wav|wave|x-wav)$/.test(blob.type))throw new Error('Use a WAV take for transcript alignment.');
        Object.assign(take,await alignTake(blob,line.text,take.duration));
        if(project.lines.includes(line)){mark();redraw();status('Lip sync aligned · save project to keep it');}
      } finally {trigger.disabled=false;}
    } else if(key==='audition') {
      const take=activeTake(line);
      if(take){
        const audition=new Audio(take.audio);
        audition.volume=line.level ?? 1;
        await audition.play();
      }
    } else if(key==='review') {switchTab('Camera');await play();}
    else if(key==='play-beat') {await playBeat();}
    else if(key==='bounce-score') {
      await download(await makeMix({...project,lines:[]}),cleanName()+'-Score.wav');status('Score WAV ready');
    }
    else if(key==='bounce') {await download(await makeMix(project),cleanName()+'-Mix.wav');status('Mix ready');}
    else if(key==='light-reset') {
      delete selectedShot().lighting.cast[selectedActor().id];
      stop();mark();redraw();
    } else if(key==='add-cut') {
      if(project.shots.length>=48)throw new Error('This project already has 48 cuts.');
      if(project.shots.some(s=>!s.timelineHidden&&s.start===time()))throw new Error('Move the playhead away from an existing cut.');
      const previous=cameraView(project,time()).shot;
      const shot={id:id(),name:'Shot '+(project.shots.length+1),start:time(),focal:previous.focal,
        target:previous.target,gate:previous.gate,squeeze:previous.squeeze,frameX:previous.frameX ?? 0,frameY:previous.frameY ?? 0};
      if(previous.camera3d){
        shot.camera3d={...previous.camera3d};
        delete shot.camera3d.zoomTo;
      }
      if(previous.lighting)shot.lighting=JSON.parse(JSON.stringify(previous.lighting));
      let shots=project.shots.filter(shot=>!shot.timelineHidden);
      if(project.timelineEdited){
        const start=frame,end=Math.min(timelineCapacity(project),...shots.filter(shot=>shot.start>time()).map(shot=>Math.round(shot.start*fps)));
        const trimmed=new Map(pictureTrack(project).filter(item=>item.start<start&&start<item.start+item.length&&item.item.edit)
          .map(item=>[item.id,start-item.start]));
        shots=shots.map(item=>trimmed.has(item.id)?{...item,edit:{...item.edit,length:trimmed.get(item.id)}}:item);
        shot.edit={length:end-start,inFrame:0,sourceLength:end-start};
      }
      commitTimelineEdit({...project,shots:[...shots,shot]});shotId=shot.id;redraw();
    } else if(key==='key-pose') {
      const actor=selectedActor(), at=time();
      if(!actor)throw new Error('Add a cast member before staging a pose.');
      const poses=actor.poses ??= [];
      if(!poses.some(pose=>pose.time===at)){
        if(poses.length>=120)throw new Error('This actor already has 120 staging keyframes.');
        poses.push({...actorPose(actor,at),time:at});
        poses.sort((a,b)=>a.time-b.time);
        mark();
      }
      poseTimes.set(actor,at);stop();redraw();
    } else if(key==='remove-pose') {
      const actor=selectedActor(), pose=actor?selectedPose(actor):null;
      if(!pose)return;
      actor.poses=actor.poses.filter(key=>key!==pose);
      const next=selectedPose(actor);
      if(next)jump(next.time);
      stop();mark();redraw();
    } else if(key==='add-title') {
      const titles=project.titles ??= [];
      if(titles.length>=48)throw new Error('This project already has 48 lower thirds.');
      const start=time();
      const title={id:id(),text:selectedActor()?.name ?? project.scene,detail:'',start,duration:Math.min(3,project.duration-start)};
      titles.push(title);titleId=title.id;stop();mark();redraw();
    } else if(key==='remove-title') {
      const title=selectedTitle();
      if(!title)return;
      project.titles=project.titles.filter(item=>item!==title);
      stop();mark();redraw();
    } else if(key==='add-line') {
      if(project.lines.length>=80)throw new Error('This project already has 80 lines.');
      const actor=selectedActor();
      if(!actor)throw new Error('Add a cast member before adding dialogue.');
      const row={id:id(),actor:actor.id,start:time(),text:'New dialogue',takes:[],active:null};
      commitTimelineEdit({...project,lines:[...project.lines,row]});lineId=row.id;redraw();
    } else if(key==='add-narration') {
      if(project.lines.length>=80)throw new Error('This project already has 80 lines.');
      const existing=project.actors.find(actor=>actor.voiceOnly);
      const narrator=existing??{id:id(),name:'Narrator',voiceOnly:true,voice:'warm',x:.5,depth:1,
        rig:defaultRig(),mouth:[.5,.5]};
      const row={id:id(),actor:narrator.id,start:time(),text:'New narration',takes:[],active:null};
      commitTimelineEdit({...project,actors:existing?project.actors:[...project.actors,narrator],
        lines:[...project.lines,row]});lineId=row.id;redraw();
    }
  }

  function png(source){return new Promise((resolve,reject)=>source.toBlob(b=>b?resolve(b):reject(new Error('PNG frame encoding failed.')),'image/png'));}
  async function exportEXR(task){
    if(exporting||sequenceLoading)return false;
    stop();
    const sequence=task.kind==='sequence',cut=sequence?clipPositions(task.source.clips):null;
    const rate=rateNumber(task.rate),size=deliveryFrames(task.to-task.from,rate);
    const samples=exrPlan(task,size,index=>{
      const frame=task.from+index*fps/rate;
      const selected=cut?sourceAt(cut,frame):null;
      return {scene:cut?selected?.clip.scene:task.source,time:(selected?.frame??frame)/fps};
    });
    const canvas=document.createElement('canvas');
    canvas.width=task.height*16/9;canvas.height=task.height;
    const picture=canvas.getContext('2d',{willReadFrequently:true});
    exporting=true;publishIntelligenceActivity();canceled=false;$('export').disabled=true;$('cancel').hidden=false;
    let job;
    try{
      await (sequence?loadWorkspaceArt(project,task.source):loadWorkspaceArt(task.source));
      ({job}=await api('render').then(r=>r.json()));
      for(const [index,{scene,time}] of samples.entries()){
        if(canceled)throw new Error('Export canceled.');
        const settings=scene.stage3d;
        const view=cameraView(scene,time);
        await prepareSceneDetail(scene,time,view);
        stage(canvas,scene,time);
        const beauty=picture.getImageData(0,0,canvas.width,canvas.height);
        const mattes=renderStage3D(settings,view,canvas.width*2,canvas.height*2,true);
        const names=settings.objects.map(o=>o.name+' ['+o.id+']');
        const lighting={};
        if(task.hdr)for(const type of ['ambient','direct','emission'])
          lighting[type]=renderStage3D(settings,view,canvas.width,canvas.height,type);
        const data=openEXR(beauty,mattes,names,lighting);
        await api('render/'+job+'/exr?frame='+(task.from+index),new Blob([data],{type:'application/octet-stream'}));
        status('Rendering EXR · '+(index+1)+' / '+size);
      }
      if(canceled)throw new Error('Export canceled.');
      const blob=await api('render/'+job+'/finish-exr',JSON.stringify({fps:rate,frameRate:task.rate??'24',sourceFrameRate:fps,width:canvas.width,height:canvas.height,
        startFrame:task.from,endFrameExclusive:task.to,channels:['Linearized preview RGBA','Camera-space Z (m)','CryptoObject00',...(task.hdr?['Scene-linear HDR ambient','Scene-linear HDR direct','Scene-linear HDR emission']:[])]})).then(r=>r.blob());
      job=null; $('cancel').hidden=true;
      const saved=await download(blob,cleanName(task.title)+'-EXR.zip');
      status(saved?'EXR archive ready':'Save canceled');
      return saved;
    }finally{
      if(job)await api('render/'+job+'/cancel').catch(()=>{});
      exporting=false;publishIntelligenceActivity();$('export').disabled=false;$('cancel').hidden=true;
      await loadWorkspaceArt();renderFrame();
    }
  }

  function paintSlate(canvas,slate,rate,first,end){
    const c=canvas.getContext('2d');
    c.save();c.scale(canvas.width/1280,canvas.height/720);
    c.fillStyle='#11151e';c.fillRect(0,0,1280,720);
    c.fillStyle='#e0ac5b';c.fillRect(100,130,6,437);
    c.font='600 23px system-ui';c.fillText('LIGHTEK STUDIO',133,189);
    c.fillStyle='#f5f0e8';c.font='700 58px system-ui';c.fillText(slate.title,133,298,1040);
    c.font='400 31px system-ui';c.fillText(slate.label||'Local review',133,372,1040);
    c.fillStyle='#c2c7d0';c.font='400 24px system-ui';
    c.fillText(Number(rate.toFixed(3))+' fps · Source frames '+first+'–'+(end-1),133,515);
    c.restore();
  }

  async function exportCut(queued=null,ventureReceipt=null) {
    if(exporting||sequenceLoading)return;
    stop();
    if(!queued&&resetActive&&resetCut)throw new Error('Close the cut preview to export your project, or open the assembled cut in the sequence editor to export it.');
    if(!queued&&directing())throw new Error('Apply the draft before exporting it from this project.');
    if(!caps.ffmpeg)throw new Error('Install FFmpeg before exporting MP4.');
    const assembling=queued?queued.kind==='sequence':sequencing();
    if(!queued&&assembling&&!sequence.clips.length)throw new Error('Add a scene to the sequence before exporting.');
    if(!queued){if(assembling)await lomSequence?.flush(true);else await lomProject?.flush(true);}
    const snapshot=queued?.source??JSON.parse(JSON.stringify(assembling?readSequence(sequence):readProject(project)));
    const scenes=assembling?snapshot.clips.map(clip=>clip.scene):[snapshot];
    if(scenes.some(scene=>scene.lines.some(line=>activeTake(line)?.lmmi?.reviewOnly)))
      throw new Error('Replace review-only LMMI takes before exporting a delivery MP4.');
    const title=queued?.title??starterOutputTitle(snapshot);
    const cut=assembling?clipPositions(snapshot.clips):null;
    const renderCanvas=document.createElement('canvas'),paintChunk=chunkExportPainter();
    const aspects=assembling?[...new Set(snapshot.clips.map(clip=>seriesAspect(clip.scene)))]:[seriesAspect(snapshot)];
    const aspect=(!queued||queued.kind==='scene'||queued.kind==='sequence')&&aspects.length===1?aspects[0]:16/9;
    const reelDelivery=!queued&&aspect===9/16&&scenes.every(scene=>scene.deliveryFrame==='portrait');
    renderCanvas.height=reelDelivery?1920:queued?.height??exportHeight;
    const verticalGraphic=!reelDelivery&&aspect<1&&scenes.every(scene=>scene.motionGraphics);
    if(verticalGraphic){renderCanvas.width=renderCanvas.height;renderCanvas.height=Math.round(renderCanvas.width/aspect/2)*2}
    else renderCanvas.width=Math.round(renderCanvas.height*aspect/2)*2;
    const range=assembling?{start:0,end:sequenceFrames(snapshot.clips)}:timelineBounds(snapshot);
    const first=queued?.from??range.start,end=queued?.to??range.end;
    const compact=!assembling&&snapshot.timelineEdited&&(!queued||queued.kind==='scene');
    const ranges=compact?timelineRanges(snapshot,first,end):[[first,end]];
    const duration=ranges.reduce((total,[a,b])=>total+b-a,0);
    if(duration<=0)throw new Error('Add a timeline clip in the export range.');
    const rate=rateNumber(queued?.rate),lead=queued?.slate?Math.ceil(queued.slate.seconds*rate):0;
    const count=deliveryFrames(duration,rate)+lead;
    if(!Number.isSafeInteger(count)||count<1||count>999999)throw Error('Choose a range of 1–999999 output frames.');
    exporting=true;publishIntelligenceActivity();canceled=false;$('export').disabled=true;$('cancel').hidden=false;
    let job;
    try {
      status('Preparing local export…');
      if(queued){
        await (assembling?loadWorkspaceArt(project,snapshot):loadWorkspaceArt(snapshot));
      }else{
        // The immutable export snapshot owns distinct layer objects; prepare
        // its editable composites before capturing frames, just as previews do.
        await Promise.all(scenes.filter(scene=>scene.motionGraphics?.cards.some(card=>card.backdrop))
          .map(scene=>loadMotionGraphics(scene.motionGraphics)));
      }
      const streaming=assembling&&(snapshot.episode||snapshot.editorial);
      const mix=streaming?undefined:await (assembling?makeSequenceMix(snapshot.clips,first,end,lead/rate):makeMix(snapshot,first,end,lead/rate,compact?ranges:null));
      if(mix&&(mix.size??mix.byteLength)>25000000)throw Error('Shorten the export range to fit the 25 MB audio transfer limit.');
      if(canceled)throw Error('Export canceled.');
      ({job}=await api('render').then(r=>r.json()));
      if(streaming){
        const audioPositions=snapshot.editorial?sequenceAudioPositions(snapshot):cut;
        const stereo=audioPositions.some(p=>guardianAudio(p.clip.scene));
        const audio=snapshot.editorial?editorialWaveChunks(audioPositions,first,end,lead/rate,stereo):
          episodeWaveChunks(audioPositions,first,end,lead/rate,stereo);
        for await(const chunk of audio){
          if(canceled)throw new Error('Export canceled.');
          await api(`render/${job}/audio?channels=${stereo?2:1}`,chunk);
        }
      }
      let frames=[], bytes=0;
      async function sendFrames(processed) {
        const start=processed-frames.length;
        const payload=frames.flatMap(frame=>{
          const header=new DataView(new ArrayBuffer(4));
          header.setUint32(0,frame.size);
          return [header.buffer,frame];
        });
        await api(`render/${job}/png-frames?start=${start}`,new Blob(payload,{type:'application/octet-stream'}));
        frames=[];bytes=0;
        status(`Rendering locally · ${Math.floor(processed/count*100)}%`);
      }
      let segment=0,elapsed=0;
      for(let i=0;i<count;i++) {
        if(canceled)throw new Error('Export canceled.');
        const offset=(i-lead)*fps/rate;
        while(segment<ranges.length-1&&offset>=elapsed+ranges[segment][1]-ranges[segment][0]){
          elapsed+=ranges[segment][1]-ranges[segment][0];segment++;
        }
        const position=ranges[segment][0]+offset-elapsed;
        const selected=assembling&&i>=lead?sourceAt(cut,position):null;
        if(i<lead)paintSlate(renderCanvas,queued.slate,rate,first,end);
        else if(queued?.kind==='dailies')await dailiesFrame(renderCanvas,snapshot,position/fps);
        else if(queued?.kind==='iso'){
          const at=position/fps,scene={...snapshot,timelineEdited:false,shots:[dailyShot(snapshot,at,queued.angle)]};
          await prepareSceneDetail(scene,at);
          stage(renderCanvas,scene,at);
        }
        else if(assembling&&!selected){
          const context=renderCanvas.getContext('2d');
          context.fillStyle='#000';context.fillRect(0,0,renderCanvas.width,renderCanvas.height);
        }else{
          const scene=selected?.clip.scene??snapshot,time=(selected?.frame??position)/fps;
          const media=scene.timelineEdited?renderMediaAt(pictureAt(scene,time),time):null;
          if(media){
            await paintChunk.draw(renderCanvas,media);
            applyRenderedOverlays(renderCanvas,media);renderDeliveryOverlay(renderCanvas,scene,time);
          }
          else{
            await prepareSceneDetail(scene,time);
            stage(renderCanvas,scene,time,null,false,true);
          }
        }
        const image=await png(renderCanvas);
        if(frames.length&&bytes+image.size>8_000_000)await sendFrames(i);
        frames.push(image);bytes+=image.size;
        if(frames.length===16||i===count-1)await sendFrames(i+1);
      }
      if(canceled)throw new Error('Export canceled.');
      $('cancel').hidden=true;status('Encoding picture and audio…');
      const file=await api(`render/${job}/finish-png?count=${count}&fps=${encodeURIComponent(queued?.rate??'24')}`,mix).then(r=>r.blob());
      job=null;
      const saved=await download(file,cleanName(title)+(queued?.kind==='dailies'?'-Dailies.mp4':queued?.kind==='iso'?'-'+cleanName(dailyAngles[queued.angle][0])+'.mp4':'-Cut.mp4'));
      status(saved?'MP4 export ready':'Save canceled');
      if(saved&&ventureReceipt)await ventureReceipt(count);
      return saved;
    } finally {
      paintChunk.dispose();
      if(job)await api(`render/${job}/cancel`).catch(()=>{});
      exporting=false;publishIntelligenceActivity();$('export').disabled=false;$('cancel').hidden=true;
      if(queued){await loadWorkspaceArt();renderFrame();}
    }
  }

  async function openProject(file) {
    if(exporting||sequenceLoading)throw new Error('Wait for the current operation to finish.');
    if(file.size>96_000_000)throw new Error('This build opens project files up to 96 MB.');
    const document=JSON.parse(await file.text());
    if(document?.format==='lightek.series'){
      const next=readSeries(document);await lomSeries?.bind(next);series=next;seriesSelection=0;switchTab('Plan');status('Series workspace opened');return;
    }
    if(document?.format==='lightek.sequence'){
      if(sequenceDirty&&!confirm('Open another sequence and discard unsaved sequence changes?'))return;
      await openSequence(document);
      return;
    }
    if(dirty&&!confirm('Open a different project and discard unsaved changes?'))return;
    await openSceneDocument(readProject(document));
  }

  async function openSceneDocument(next,record=null){
    const restoreCreation=resetActive;
    // Opening a saved project is not starting a new production. Older and
    // pre-production documents need not have a creator objective, so sending
    // them back through the creation launcher hides their loaded content.
    const hasPlan=Boolean(next.showBible||next.productionPack||next.planning?.script?.trim());
    const hasScene=Boolean(next.actors.length||next.lines.length||next.motionGraphics||next.measuredSet||
      next.stage3d?.objects.length||next.ground||next.procedural||next.titles?.length||
      next.captions?.length||next.videoRender||next.shots.length>1||next.storyboard?.blocks.length);
    const music=next.creator?.objective==='audio'||Boolean(next.musicSession&&!hasScene&&!hasPlan);
    const planning=(isStoryProduction(next)||hasPlan&&!hasScene)&&!music;
    const workspace=music?'Music':planning?'Plan':'Camera';
    await showProject(next,{workspace,record});
    if(restoreCreation&&next.creator&&(next.creator.objective==='animation'||(!next.motionGraphics&&workspace==='Camera')))openCreative();
    status('Project opened');
  }

  async function openSequence(document,record=null) {
    const next=readSequence(document);
    if(sequenceLoading)return;
    sequenceLoading=true;
    try{
      stop();await loadWorkspaceArt(project,next);await lomSequence?.bind(next,record);
      sequence=next;positions=clipPositions(next.clips);clipId=null;sequenceFrame=0;trackIndex=0;trackClip=0;
      sequenceDirty=false;tab='Sequence';creatorMode=null;resetActive=false;resetPreview=null;resetCut=null;creative.clear();redraw();status('Sequence opened');
    }finally{sequenceLoading=false;}
  }

  async function showProject(next,{preserveReferences=false,workspace='Camera',cut=sequence,record=null,draft=false}={}) {
    if(sequenceLoading)throw new Error('Wait for the sequence to finish opening.');
    stop();await loadWorkspaceArt(next,cut);
    if(draft){await lomProject?.flush();lomProject?.reset();}
    else await lomProject?.bind(next,record);
    if(cut!==sequence){await lomSequence?.flush();lomSequence?.reset();}
    drag=null;creatorMode=null;resetActive=false;resetPreview=null;resetCut=null;creative.clear();
    creatorProposal=null;creatorProduct=false;creatorProductFields={};creatorMessage='';
    creatorRequest='';fabricationOpen=false;project=next;projectRevision++;frame=0;bassOctave=2;
    clearTimelineHistory();
    if(!preserveReferences)references.clear();
    selectedBlocks.clear();chunkJobs=[];chunkEpisode=null;chunkSignature='';
    bibleEntry=null;selectedNle=null;directorDraft=null;directorFrame=0;directorScene=0;directorSource='';lomCastChoices=[];lomCastProject='';
    productionReels=[];reelChoice=0;bibleEpisode=0;packSegment=0;reviewStart=0;reviewEnd=null;renderSource='scene';renderOutput='mp4';
    actorId=project.actors[0]?.id;shotId=project.shots[0].id;lineId=project.lines[0]?.id;
    if(cut!==sequence){sequence=cut;positions=[];sequenceFrame=0;clipId=null;sequenceDirty=false;}
    proceduralRecipe=Object.prototype.hasOwnProperty.call(setRecipes,project.procedural?.recipe)?project.procedural.recipe:'interior';
    proceduralSeed=Number.isInteger(project.procedural?.seed)?clamp(project.procedural.seed,0,99999):1;
    tab=workspace;screenplayTools=false;productionRole=null;outlineIndex=Math.max(0,productionScenes(project).findIndex(s=>s.current));propId=null;object3DId=null;dirty=false;redraw();
    if(next.videoRender)pollChunks();
  }

  async function newProject() {
    if((dirty||sequenceDirty)&&!confirm('Start a new project and discard unsaved changes?'))return;
    await showProject(blankProject(),{workspace:'Set',cut:blankSequence(),draft:true});
    creative.chooseType();openCreative();status('Choose a project type');
  }

  async function newDialogueScene() {
    if(dirty&&!confirm('Start a new scene and discard unsaved scene changes?'))return;
    const next=blankProject({title:project.title,show:project.show});
    if(project.creator)next.creator={...project.creator};
    if(project.seriesBibles)next.seriesBibles=JSON.parse(JSON.stringify(project.seriesBibles));
    await showProject(next,{workspace:'Set'});
    mark();status('New scene · empty stage');
  }

  async function openSample() {
    if(dirty&&!confirm('Open the Signed example and discard unsaved scene changes?'))return;
    await showProject(sample());
    status('Signed example opened');
  }

  async function planAction(command) {
    if(exporting)return;
    if(tab!=='Plan')switchTab('Plan');
    const source=project.planning?.script ?? '';
    if(command==='produce-episode'){
      if(!lomProject)throw Error('Open a local Studio project first.');
      const record=await lomProject.flush(true);
      return produceEpisode(await lomSend({action:'intelligenceRun',project:record.id,revision:record.revision,
        program:'Nevaeh.produceEpisode()'}));
    }
    if(command==='advanced'||command==='workbench'){
      screenplayTools=command==='advanced';drawPlanWorkspace();drawPlanInspector();return;
    }
    if(command.startsWith('workbench-scene-')){
      outlineIndex=Number(command.slice('workbench-scene-'.length));drawPlanWorkspace();drawPlanInspector();return;
    }
    if(command.startsWith('cast-create-')||command.startsWith('cast-import-')||command.startsWith('cast-design-')||command.startsWith('cast-legacy-')){
      const role=workbenchState(project,outlineIndex).selected?.roles[Number(command.slice(command.lastIndexOf('-')+1))];
      if(!role)throw Error('Select a cast role.');
      if(command.startsWith('cast-design-')){
        if(!role.actor)throw Error('Assign a character first.');
        if(role.actor.chibiRig?.meta?.illustratedBaseline||role.actor.chibiRig?.meta?.neutralVisiblePlates){actorId=role.actor.id;productionRole=role.speaker;switchTab('Rig');await characterAction('character-illustrated-variant');return;}
        if(role.actor.chibiRig?.meta?.glamRecipe?.components){actorId=role.actor.id;productionRole=role.speaker;switchTab('Rig');await characterAction('character-modular-variant');return;}
        openHumanComposer({role,actor:role.actor,template:roleFoundation(role)});
        return;
      }
      const create=command.startsWith('cast-create-')||command.startsWith('cast-legacy-');
      if(create){
        if(command.startsWith('cast-legacy-')){openHumanComposer({role,template:roleFoundation(role),legacy:true});return;}
        productionRole=role.speaker;switchTab('Rig');await characterAction('character-modular-new');return;
      }
      productionRole=role.speaker;
      chibiMode='new';chibiOpen=true;
      switchTab('Rig');
      if(create){$('chibi-author-form')?.elements.name.focus();$('chibi-author-form')?.scrollIntoView({block:'nearest'});}
      else await characterAction('character-chibi-image');
      return;
    }
    if(command==='granny-performance'){
      if(caps.lomProcedures){
        switchTab('Nevaeh');await directorAction('director-lom-plan');return;
      }
      if(!confirm('Stage the editable 42-second opening performance? This replaces the current scene set, camera cuts and actor pose clips, keeping the script, cast and dialogue takes.'))return;
      const next=stageGrannyOpening(project);
      stop();commitTimelineEdit(next);frame=0;shotId=project.shots[0].id;lineId=project.lines[0]?.id;switchTab('Camera');redraw();
      status('Opening performance staged · editable set, eight cuts, facial motion, IK and hand props. Dialogue recordings still required.');return;
    }
    if(command==='workbench-stage'||command==='workbench-save-scene'){
      const separate=command==='workbench-save-scene';
      const next=prepareStoryScene(project,outlineIndex,fps,{separate});
      if(separate){
        const blob=new Blob([JSON.stringify(next)],{type:'application/json'});
        if(blob.size>96_000_000)throw Error('Scene draft exceeds the 96 MB save limit.');
        if(await download(blob,cleanName()+'-Scene-'+(outlineIndex+1)+'.ltkstudio'))status('Scene draft saved · Open it to continue production.');
        return;
      }
      stop();commitTimelineEdit(next);frame=0;shotId=project.shots[0].id;lineId=project.lines[0]?.id;redraw();
      status('Scene timeline prepared · '+project.shots.length+' cuts · '+project.lines.length+' dialogue clips');
      return;
    }
    if(command.startsWith('documentary-'))return documentaryAction(command);
    if(/^(bible-|pack-|reel-|series-|catalog$)/.test(command))return libraryPlan(command);
    if(command==='new') {
      if(source&&!confirm('Replace the screenplay in this project?'))return;
      const planning=project.planning ??= emptyPlanning();
      planning.script='Title: '+project.show+'\n\nINT. '+project.scene.toUpperCase()+' - DAY\n\n';
      planning.casting={};outlineIndex=0;
      mark();drawPlanWorkspace();drawPlanInspector();$('plan-script').focus();
    } else if(command==='import') {
      if(!source||confirm('Replace the screenplay in this project?'))$('screenplay-file').click();
    } else if(command==='export') {
      if(!source.trim())throw new Error('Add or import a screenplay before saving Fountain.');
      if(await download(new Blob([source],{type:'text/plain;charset=utf-8'}),cleanName()+'.fountain'))status('Screenplay saved');
    } else if(command==='refresh') {
      drawPlanInspector();status('Scene outline refreshed');
    } else if(command==='notes') {
      $('plan-notes').focus();
      $('plan-notes').scrollIntoView({block:'nearest'});
    } else if(command==='focus'||command==='block'||command==='infer') {
      const {title,scenes}=parseScreenplay(source), scene=scenes[outlineIndex];
      if(!scene)throw new Error('Select a screenplay scene first.');
      if(command==='focus') {
        const editor=$('plan-script');
        editor.focus();
        editor.setSelectionRange(scene.offset,scene.offset+scene.heading.length);
        editor.scrollTop=Math.max(0,(scene.line-2)*parseFloat(getComputedStyle(editor).lineHeight));
        return;
      }
      const draft=command==='infer'?
        {...scene,directions:[...inferBlocking(project,scene,fps),...scene.directions]}:scene;
      const blocked=readProject(blockScreenplayScene(project,draft,title,fps));
      const data=new Blob([JSON.stringify(blocked)],{type:'application/json'});
      if(data.size>96_000_000)throw new Error('Blocked scene exceeds the 96 MB save limit.');
      if(await download(data,cleanName()+'-Scene-'+(outlineIndex+1)+'.ltkstudio')) {
        status('Blocked scene saved · '+blocked.lines.length+' dialogue clips · '+blocked.shots.length+' shots');
      }
    }
  }

  $('dimension-preset-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||exporting)return;
    try{
      if(file.size>32_768)throw new Error('Choose a Blender dimension preset under 32 KB.');
      const target=project, previous=target.measuredSet, importedId=id();
      const source=JSON.parse(await file.text());
      if(exporting||target!==project||previous!==target.measuredSet)return;
      const set=importDimensionPreset(source,previous,importedId);
      if(source.kind==='ROOM'&&previous&&!confirm('Replace the measured set with this Blender room preset?'))return;
      if(exporting||target!==project||previous!==target.measuredSet)return;
      target.measuredSet=set;propId=source.kind==='ROOM'?null:importedId;tab='Set';
      stop();mark();redraw();status('Blender dimensions imported');
    }catch(error){report(error);}
  });

  $('measured-set-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||exporting)return;
    try {
      if(file.size>128_000)throw new Error('Choose a set file under 128 KB.');
      const target=project, previous=target.measuredSet;
      const set=readSetFile(JSON.parse(await file.text()));
      if(exporting||target!==project||previous!==target.measuredSet)return;
      target.measuredSet=set;propId=null;tab='Set';
      stop();mark();redraw();status('Measured set opened');
    }catch(error){report(error);}
  });

  $('screenplay-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||exporting)return;
    try {
      if(file.size>screenplayLimit*4)throw new Error('The screenplay file is too large.');
      const target=project, previous=target.planning?.script ?? '';
      const source=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
      if(source.length>screenplayLimit)throw new Error('Use a screenplay up to 256,000 characters.');
      if(target!==project||exporting||(target.planning?.script ?? '')!==previous)return;
      const planning=project.planning ??= emptyPlanning();
      planning.script=source;planning.casting={};outlineIndex=0;
      mark();switchTab('Plan');status('Fountain screenplay imported');
    }catch(error){report(error);}
  });
  $('plan-workspace').addEventListener('input',e=>{
    const {target}=e;
    if(exporting||!['plan-script','plan-notes'].includes(target.id))return;
    const planning=project.planning ??= emptyPlanning();
    if(target.id==='plan-script'){
      planning.script=target.value;
      drawPlanInspector();
    } else planning.notes=target.value;
    mark();
  });

  document.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const {actor,shot,line,tab:destination,action:work,transport}=button.dataset;
    if(button.dataset.file)window.lightekNativeCommand(button.dataset.file);
    else if(button.dataset.mode){
      const mode=button.dataset.mode;
      if(button.getAttribute('aria-pressed')!=='true'){
        const last=lastModeTools.get(mode);
        switchTab(last==='Import'&&!project.blend?studioModes[mode][0]:last??studioModes[mode][0]);
      }
    }
    else if(button.dataset.nle){
      selectNle(button.dataset.nle,button.dataset.nleId);
    }
    else if(button.dataset.boardAction){
      storyboardAction(button.dataset.boardAction,button.closest('[data-board-block]')?.dataset.boardBlock).catch(report);
    }
    else if(button.dataset.plan)planAction(button.dataset.plan).catch(report);
    else if(button.dataset.sceneEffect){
      const effect=project.effects?.find(e=>e.id===button.dataset.sceneEffect);if(effect&&!exporting&&!sequenceLoading){jump(effect.start);try{openEffectsWorkshop(effect.id);}catch(e){report(e);}}
    }
    else if(button.dataset.chibiActor){
      if(exporting||sequenceLoading)return;
      actorId=button.dataset.chibiActor;chibiClip=Number(button.dataset.chibiClip);
      const clip=selectedActor()?.chibiRig?.clips[chibiClip];
      if(clip){switchTab('Rig');jump(clip.start);redraw();}
    }
    else if(actor){actorId=actor;switchTab('Rig');}
    else if(shot){creatorMode=null;selectedNle=null;shotId=shot;jump(selectedShot().start);tab='Camera';redraw();}
    else if(line){creatorMode=null;selectedNle=null;lineId=line;jump(selectedLine().start);tab='Voice';redraw();}
    else if(button.dataset.titleClip){titleId=button.dataset.titleClip;jump(selectedTitle().start);tab='Finish';redraw();}
    else if(button.dataset.editorialTrack!==undefined){
      trackIndex=Number(button.dataset.editorialTrack);trackClip=Number(button.dataset.editorialClip);
      seek(sequence.editorial.tracks[trackIndex].clips[trackClip].start);
      timeline();drawPanel();
    }
    else if(button.dataset.sequenceClip){
      clipId=button.dataset.sequenceClip;
      jump(positions.find(entry=>entry.clip.id===clipId).start/fps);
      redraw();
    } else if(button.dataset.draftShot||button.dataset.draftLine||button.dataset.draftTitle){
      const scene=directorDraft?.scene;
      const item=scene?.shots.find(shot=>shot.id===button.dataset.draftShot)
        ??scene?.lines.find(line=>line.id===button.dataset.draftLine)
        ??scene?.titles?.find(title=>title.id===button.dataset.draftTitle);
      if(item)jump(item.start);
    } else if(destination)switchTab(destination);
    else if(work?.startsWith('chunks-'))chunksAction(work.slice(7),button.closest('[data-chunk-id]')?.dataset.chunkId).catch(report);
    else if(work)action(work).catch(report);
    else if(transport)navigate(transport);
  });
  bibleWorkspace.addEventListener('change',event=>bibleInput(event.target).catch(report));
  $('show-profile-file').addEventListener('change',async event=>{
    const input=event.target,file=input.files[0],source=project;
    input.value='';
    if(!file||exporting||sequenceLoading)return;
    try{
      if(file.size>70_000_000)throw new Error('Choose a show profile under 70 MB.');
      const document=JSON.parse(await file.text());
      if(source!==project||exporting)return;
      if(document?.format!=='lightek.show-profile'||document.version!==1)throw new Error('Choose a version 1 .ltkshow file.');
      const incoming={active:document.profile?.id,profiles:[document.profile],assets:document.assets};
      validateBibleLibrary(incoming);
      const current=project.seriesBibles??{active:null,profiles:[],assets:{}};
      if(current.profiles.some(profile=>profile.id===incoming.active)){
        chooseBible(incoming.active);status('Selected the copy of this show already in the project');return;
      }
      if(Object.keys(incoming.assets).some(path=>Object.prototype.hasOwnProperty.call(current.assets,path))){
        throw new Error('This show has reference paths that are already in the project.');
      }
      const library={active:incoming.active,profiles:[...current.profiles,...incoming.profiles],
        assets:{...current.assets,...incoming.assets}};
      validateBibleLibrary(library);
      project.seriesBibles=library;chooseBible(library.active);status('Show profile imported');
    }catch(error){report(error);}
  });
  chunkWorkspace.addEventListener('change',event=>{
    const input=event.target,id=input.closest('[data-chunk-id]')?.dataset.chunkId;
    const episodeId=project.videoRender?.episodeId;
    if(!episodeId)return;
    if(input.hasAttribute('data-chunk-backend')&&id){
      chunkRequest('backend',{episodeId,id,backend:input.value}).then(pollChunks).catch(report);
    }else if(input.hasAttribute('data-chunk-quality')&&id){
      chunkRequest('quality',{episodeId,id,quality:input.value}).then(pollChunks).catch(report);
    }else if(input.hasAttribute('data-queued-quality')&&input.value){
      const quality=input.value;
      input.value='';
      chunkRequest('queued-quality',{episodeId,quality}).then(pollChunks).catch(report);
    }
  });
  document.addEventListener('input',event=>storyboardInput(event.target));
  boardGrid.addEventListener('change',event=>{
    const input=event.target;
    if(input.dataset.boardField!=='reference'||!input.files[0]||exporting)return;
    const block=project.storyboard?.blocks.find(block=>block.id===input.closest('[data-board-block]')?.dataset.boardBlock);
    if(block?.actor)loadVoiceReference(project,block.actor,input.files[0]).catch(report);
  });
  $('music-workspace').addEventListener('click',()=>switchTab(tab==='Music'?'Camera':'Music'));
  $('score-workspace').addEventListener('click',e=>{
    const liveKey=e.target.closest('[data-live-pitch]');if(liveKey&&e.detail===0){const key='accessible-'+liveKey.dataset.livePitch;pressLive(key,Number(liveKey.dataset.livePitch));setTimeout(()=>releaseLive(key),230);return;}
    const ruler=e.target.closest('[data-daw-ruler]'),lane=e.target.closest('[data-daw-lane]');
    if(ruler||lane&&!e.target.closest('button')){const elm=ruler||lane,r=elm.getBoundingClientRect();musicCursor=Math.max(0,Math.min(300,(e.clientX-r.left)/r.width*Number(elm.dataset.scale)));if(lane){musicTrack=lane.dataset.dawLane;const tr=musicSession().tracks.find(t=>t.id===musicTrack);musicClip=tr?.clips[0]?.id;pianoBar=Math.floor(musicCursor*(musicSession().tempo??90)/240);}drawScoreWorkspace();return;}
    const musicButton=e.target.closest('button[data-music-action]');
    if(musicButton){musicAction(musicButton.dataset.musicAction,musicButton.value,musicButton).catch(report);return;}
    const cell=e.target.closest('button[data-beat-step],button[data-score-bar]');
    if(!cell||exporting)return;
    stop();
    const pattern=project.scorePattern ??= emptyPattern();
    const {beatStep,channel,pitch,scoreBar}=cell.dataset;
    const step=Number(beatStep);
    if(scoreBar!==undefined) {
      const bar=Number(scoreBar), index=pattern.skipBars.indexOf(bar);
      if(index<0)pattern.skipBars.push(bar);else pattern.skipBars.splice(index,1);
    } else if(channel) {
      const steps=pattern.steps[channel], index=steps.indexOf(step);
      if(index<0)steps.push(step);else steps.splice(index,1);
    } else {
      const key=Number(pitch), index=pattern.bass.findIndex(note=>note.step===step&&note.pitch===key);
      if(index<0 && pattern.bass.length>=256){report(new Error('This pattern holds up to 256 bass notes.'));return;}
      if(index<0)pattern.bass.push({step,pitch:key});else pattern.bass.splice(index,1);
    }
    cell.setAttribute('aria-pressed',String(cell.getAttribute('aria-pressed')!=='true'));
    mark();
  });
  $('score-workspace').addEventListener('pointerdown',e=>{const key=e.target.closest('[data-live-pitch]');if(!key)return;e.preventDefault();pressLive('p'+e.pointerId,Number(key.dataset.livePitch));});
  document.addEventListener('pointerup',e=>releaseLive('p'+e.pointerId));document.addEventListener('pointercancel',e=>releaseLive('p'+e.pointerId));
  window.addEventListener('blur',releaseAllLive);
  $('score-workspace').addEventListener('dragstart',e=>{const clip=e.target.closest('.session-clip');if(!clip)return;const r=clip.getBoundingClientRect();musicDrag={track:clip.dataset.track,id:clip.value,offset:(e.clientX-r.left)/clip.parentElement.clientWidth*Number(clip.parentElement.dataset.scale)};e.dataTransfer.setData('text/plain',clip.value);e.dataTransfer.effectAllowed='move';});
  $('score-workspace').addEventListener('dragover',e=>{if(musicDrag&&e.target.closest('[data-daw-lane]')){e.preventDefault();e.dataTransfer.dropEffect='move';}});
  $('score-workspace').addEventListener('drop',e=>{const lane=e.target.closest('[data-daw-lane]'),drag=musicDrag;musicDrag=null;if(!lane||!drag)return;e.preventDefault();try{const s=musicClone(),from=s.tracks.find(t=>t.id===drag.track),to=s.tracks.find(t=>t.id===lane.dataset.dawLane),c=from?.clips.find(c=>c.id===drag.id);if(!c||!to||to.performance||to.rhythm)throw Error('Drop audio on an audio track.');const r=lane.getBoundingClientRect(),at=Math.max(0,(e.clientX-r.left)/r.width*Number(lane.dataset.scale)-drag.offset);if(from!==to){from.clips=from.clips.filter(x=>x.id!==c.id);to.clips.push(c);}c.start=Math.round(at*100)/100;musicClip=c.id;musicTrack=to.id;musicPane='sample';commitMusic(s);}catch(error){report(error);}});
  $('score-workspace').addEventListener('dragend',()=>{musicDrag=null;});
  $('score-workspace').addEventListener('change',e=>{
    if(exporting)return;
    const {target}=e;
    if(target.id==='rhythm-source-section'){rhythmSourceSection=target.value;return;}
    if(target.id==='rhythm-source-part'){rhythmSourcePart=target.value;return;}
    if(target.hasAttribute('data-rhythm-import')){const files=Array.from(target.files);if(files.length)importRhythmSamples(files).catch(report);return;}
    if(target.dataset.rhythmField){try{
      const field=target.dataset.rhythmField;
      if(field==='bar'){rhythmPage(Number(target.value),0);return;}
      if(field==='half'){rhythmPage(rhythmBar,Number(target.value));return;}
      if(field==='previewRange'){rhythmPreviewBar=target.value==='bar';if(rhythmPreviewWanted)startRhythmPreview().catch(report);else drawScoreWorkspace();return;}
      if(field==='selectedStep'){rhythmStep=Number(target.value);drawScoreWorkspace();return;}
      if(!target.validity.valid)throw Error('Value outside allowed range.');
      editRhythm((p,s)=>{
        if(field==='preset'){if(target.value)changePreset(p,target.value);}
        else if(field==='steps'){changeGrid(p,Number(target.value));rhythmHalf=0;rhythmStep=rhythmBar*p.steps;}
        else if(field==='phraseBars'){const bars=Number(target.value);if(bars<phraseBars(p)&&!confirm('Shorten the phrase and remove hits outside the new length?'))return;resizePhrase(p,bars);rhythmBar=Math.min(rhythmBar,bars-1);}
        else if(field==='swing'||field==='bars')p[field]=Number(target.value);
        else{const lane=p.lanes.find(l=>l.id===target.dataset.lane);if(!lane)return;rhythmLane=lane.id;
          if(field==='patch'){lane.patch=target.value;if(lane.patch!=='custom'){delete lane.sourceId;delete lane.trimIn;delete lane.trimOut;delete lane.rate;delete lane.pitch;delete lane.length;for(const n of lane.events??[])delete n.articulation;}}
          else if(field==='source'){const a=s.sources.find(a=>a.id===target.value);if(a)configureRhythmSample(lane,a,s);}
          else if(field==='name')lane.name=target.value.trim();
          else if(field.startsWith('event-')){materializeLane(p,lane);const n=stepEvents(p,lane,rhythmStep)[Number(target.dataset.event)];if(n){const k=field.slice(6);if(k==='articulation'){if(target.value)n.articulation=target.value;else delete n.articulation;}else n[k]=Number(target.value);}}
          else if(['level','pan','pitch','length','trimIn','trimOut','rate'].includes(field)){lane[field]=Number(target.value);if(['trimIn','trimOut','rate'].includes(field)&&lane.patch==='custom'){const a=s.sources.find(a=>a.id===lane.sourceId);lane.length=Math.max(.03125,Math.min(64,((lane.trimOut??a.duration)-(lane.trimIn??0))/(lane.rate??1)*(s.tempo??90)/60));}}
        }
      });
    }catch(error){report(error);drawScoreWorkspace();}return;}
    if(target.id==='daw-library-search'){musicLibraryFilter=target.value;drawScoreWorkspace();return;}
    if(target.id==='music-instrument-patch'){musicInstrument=target.value;return;}
    if(target.dataset.mixTrack){try{const s=musicClone(),t=s.tracks.find(t=>t.id===target.dataset.mixTrack);if(t&&['gainDb','pan'].includes(target.dataset.mixField)){t[target.dataset.mixField]=Number(target.value);commitMusic(s);}}catch(error){report(error);}return;}
    if(target.hasAttribute('data-session-import')){const file=target.files?.[0],current=project,rev=projectRevision;if(!file)return;(async()=>{if(file.size>65e6)throw Error('Session file exceeds local storage limit.');const doc=JSON.parse(await file.text());if(doc?.format!=='lightek.music-session'||doc.version!==1)throw Error('Invalid session file.');const next=validateSession(doc.session);if(project!==current||projectRevision!==rev)return;if(musicSession().tracks.length&&!confirm('Replace the current music session?'))return;chooseMusicTrack(next);musicSection=0;musicCursor=0;commitMusic(next);status('Reusable session loaded');})().catch(report);return;}
    if(target.hasAttribute('data-label-import')||target.hasAttribute('data-music-import')){const files=Array.from(target.files);if(files.length)importAudioFiles(files,target.hasAttribute('data-label-import'),target.hasAttribute('data-music-target')).catch(report);return;}
    if(target.dataset.musicField){try{musicField(target);}catch(error){report(error);drawScoreWorkspace();}return;}
    if(target.id==='music-instrument-patch'||target.id==='session-root'||target.id==='session-sample-channel'||target.id==='label-kind'||target.id==='session-pattern-bars')return;
    if(target.id==='bass-octave') {
      stop();bassOctave=Number(target.value);drawScoreWorkspace();$('bass-octave').focus();
      return;
    }
    const pattern=project.scorePattern ??= emptyPattern();
    stop();
    if(target.dataset.scoreLevel)pattern.levels[target.dataset.scoreLevel]=Number(target.value);
    else if(target.dataset.scoreInstrument){
      pattern.instruments??={};pattern.instruments[target.dataset.scoreInstrument]=target.value;
    }
    else if(target.id==='beat-preset'&&target.value) {
      const preset=beatPresets[target.value];
      pattern.steps=Object.fromEntries(Object.entries(preset.steps).map(([id,steps])=>[id,steps.slice()]));
      pattern.bass=preset.bass.map(note=>({...note}));
      drawScoreWorkspace();$('beat-preset').focus();
    }
    mark();
  });
  $('panel').addEventListener('input',e=>{
    if(e.target.id==='director-request')directorRequest=e.target.value;
    if(e.target.dataset.slider){
      const exact=e.target.parentElement.querySelector('[data-field]');
      exact.value=exact.dataset.units?displayLength(Number(e.target.value),exact.dataset.units):e.target.value;
    }
  });
  $('panel').addEventListener('toggle',event=>{
    const card=event.target;
    if(!card.isConnected||!card.dataset.inspectorCard)return;
    if(card.open)collapsedInspectorCards.delete(card.dataset.inspectorCard);
    else collapsedInspectorCards.add(card.dataset.inspectorCard);
  },true);
  $('panel').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.target.closest('.slider-field [data-field]')){
      e.preventDefault();e.target.blur();
    }
  });
  $('voice-rack-workspace').addEventListener('change',e=>{
    if(e.target.dataset.gridField)changeVocalGrid(e.target);
    else if(e.target.dataset.rackField)changeVoiceRack(e.target);
    else if(e.target.dataset.field)fieldChanged(e.target).catch(report);
  });
  $('panel').addEventListener('change',e=>{
    if(e.target.dataset.slider){
      const focused=document.activeElement===e.target, key=e.target.dataset.slider;
      fieldChanged(e.target.parentElement.querySelector('[data-field]')).catch(report).finally(()=>{
        if(!focused||document.activeElement!==document.body)return;
        const slider=Array.from($('panel').querySelectorAll('[data-slider]')).find(item=>item.dataset.slider===key);
        slider?.focus({preventScroll:true});
      });
    } else if(e.target.dataset.field)fieldChanged(e.target).catch(report);
    else if(e.target.dataset.speaker&&!exporting){
      const {value,dataset:{speaker}}=e.target;
      const planning=project.planning ??= emptyPlanning();
      if(value)planning.casting={...planning.casting,[speaker]:value};
      else delete planning.casting[speaker];
      mark();drawPlanWorkspace();drawPlanInspector();
    }
  });
  $('play').addEventListener('click',()=>play().catch(report));
  $('loop').addEventListener('click',()=>{
    loopPlayback=!loopPlayback;
    $('loop').setAttribute('aria-pressed',String(loopPlayback));
  });
  $('production-toggle').addEventListener('click',()=>{
    const toggle=$('production-toggle');
    const open=toggle.getAttribute('aria-expanded')==='true';
    toggle.setAttribute('aria-expanded',String(!open));
    $('production-bin').hidden=open;
    document.querySelector('.workspace').classList.toggle('hide-production',open);
    metalPreview?.hide();
    renderFrame();
  });
  $('scrub').addEventListener('input',e=>{stop();seek(Number(e.target.value));});
  const lanes=$('lanes');
  let drag=null;
  function rulerBox() {return lanes.querySelector('.ruler .track').getBoundingClientRect();}
  function scrubTimeline(e) {
    const box=rulerBox();
    seek((e.clientX-box.left)/box.width*frameCount());
  }

  $('snap').addEventListener('click',()=>{
    const button=$('snap');
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
  });
  $('timeline-zoom').addEventListener('input',e=>{
    stop();drag=null;
    lanes.style.width=(Number(e.target.value)*100)+'%';
    timeline();seek(displayFrame());
    const scroll=$('timeline-scroll');
    const position=rulerBox().width*displayFrame()/Math.max(1,frameCount());
    scroll.scrollLeft=Math.max(0,position-scroll.clientWidth*.5);
  });
  function selectNle(kind,id,seekIntoClip=true) {
    if(exporting||sequencing()||directing())return;
    const clip=timelineClips(project).find(item=>item.kind===kind&&item.id===id);
    if(!clip)return;
    selectedNle={kind,id};
    if(kind==='picture')shotId=id;
    if(kind==='voice')lineId=id;
    creatorMode=null;tab=kind==='caption'?'Captions':kind==='voice'?'Voice':'Camera';
    stop();
    if(seekIntoClip&&(frame<clip.start||frame>=clip.start+clip.length))frame=clip.start;
    redraw();
    [...lanes.querySelectorAll('[data-nle]')].find(node=>node.dataset.nle===kind&&node.dataset.nleId===id)?.focus({preventScroll:true});
  }

  let captionImportTiming='delivery';

  function captionsPanel(heading){
    const style=captionStyle(project,activeBible(project));
    const color=(key,label)=>'<label>'+label+'<input type="color" data-field="caption-style-'+key+'" value="'+style[key]+'"></label>';
    const checkbox=(key,label)=>'<label class="inline"><input type="checkbox" data-field="caption-style-'+key+'" '+
      (style[key]?'checked':'')+'> '+label+'</label>';
    const occupied=captionTrack(project).some(cue=>cue.text.trim());
    const hasSeries=Boolean(activeBible(project));
    return heading('Captions',
      '<div class="actions">'+button('Add caption','data-action="caption-add"')+
      button('Generate from dialogue','data-action="caption-dialogue" '+(!project.lines.length?'disabled':''))+
      button('Generate from script','data-action="caption-script"')+'</div>'+
      '<div class="actions">'+button('Import SRT','data-action="caption-import"')+
      button('Import SRT at scene time','data-action="caption-import-source"')+
      button('Export SRT','data-action="caption-export" '+(!occupied?'disabled':''))+'</div>'+
      '<p>Delivery SRT follows the exported edit. Scene-time import uses the uncut project clock.</p>')+
      heading('Caption style',
        select('Bold font','caption-style-font',Object.entries(captionFonts),style.font)+
        field('Size','caption-style-size',style.size,4,12,1)+
        field('Vertical position (%)','caption-style-position',style.position,42,78,1)+
        '<div class="caption-colors">'+color('fill','Text color')+color('outline','Outline color')+
        color('background','Pill color')+color('accent','Highlight color')+'</div>'+
        checkbox('shadow','Shadow')+checkbox('pill','Pill background')+
        select('Highlight','caption-style-highlight',[['none','None'],['line','Active line'],['word','Active word']],style.highlight)+
        '<div class="actions">'+button('Use Series defaults','data-action="caption-reset" '+(!project.captionStyle?'disabled':''))+
        button('Save as Series default','data-action="caption-save-series" '+(!hasSeries?'disabled':''))+
        button('Toggle safe-zone guides','data-action="caption-guides"')+'</div>');
  }

  function appendCaptions(captions){
    const next=[...(project.captions??[]),...captions].sort((a,b)=>a.start-b.start);
    commitTimelineEdit({...project,captions:next});stop();redraw();
  }

  function captionScriptRecords(){
    const capacity=timelineCapacity(project);
    const spans=project.storyboard?boardSpans(project.storyboard):[];
    const voice=new Map(dialogueTrack(project).map(clip=>[clip.id,clip]));
    const scripted=spans.filter(({block,from})=>!block.detached&&block.text.trim()&&from<capacity)
      .map(span=>{
        const {block,from,to}=span,line=boundBlock(project,span,fps);
        const clip=voice.get(line?.id);
        return clip?{start:clip.start,length:clip.length,text:line.text,line,take:activeTake(line)}:
          {start:from,length:Math.min(to,capacity)-from,text:block.text};
      });
    if(scripted.length)return scripted;
    const source=project.planning?.script??'';
    const parsed=parseScreenplay(source);
    const lines=(parsed.scenes[outlineIndex]??parseScreenplay('INT. SCENE\n\n'+source).scenes[0])?.dialogue??[];
    let cursor=frame;
    const records=[];
    for(const line of lines){
      const length=Math.max(fps,Math.ceil(line.text.split(/\s+/).length*.42*fps));
      if(cursor+length>capacity)throw new Error('Extend the scene or move the playhead earlier to fit the script captions.');
      records.push({start:cursor,length,text:line.text});
      cursor+=length+Math.round(fps*.25);
    }
    return records;
  }

  async function captionAction(key){
    if(sequencing()||directing())return;
    if(key==='add'){
      const caption=newCaption(id(),frame,Math.min(fps*2,timelineCapacity(project)-frame),'Caption');
      appendCaptions([caption]);selectNle('caption',caption.id,false);
    }else if(key==='dialogue'||key==='script'){
      const records=key==='dialogue'?dialogueTrack(project).map(clip=>({
        start:clip.start,length:clip.length,text:clip.item.text,line:clip.item,take:activeTake(clip.item)
      })):captionScriptRecords();
      if(!records.length)throw new Error('Add dialogue or select a screenplay scene with dialogue.');
      const captions=generateCaptions(records,captionTrack(project),id,fps);
      if(!captions.length)throw new Error('There is no uncaptioned dialogue in this range.');
      appendCaptions(captions);status(captions.length+' captions added');
    }else if(key==='detach'){
      const clip=currentNle();
      if(clip?.kind!=='caption'||!clip.item.link)return;
      const {link,...detached}=clip.item;
      const captions=project.captions.map(cue=>cue.id===detached.id?detached:cue);
      commitTimelineEdit({...project,captions});stop();redraw();
      status('Caption detached from dialogue');
    }else if(key==='import'||key==='import-source'){
      captionImportTiming=key==='import'?'delivery':'source';
      $('caption-file').click();
    }else if(key==='export'){
      const text=exportSRT(captionTrack(project),timelineRanges(project),fps);
      if(!text)throw new Error('No captions fall inside the delivery ranges.');
      if(await download(new Blob([text],{type:'application/x-subrip'}),cleanName(project.title)+'.srt'))status('Captions exported');
    }else if(key==='reset'){
      delete project.captionStyle;mark();drawPanel();renderFrame();
    }else if(key==='save-series'){
      const profile=activeBible(project);
      if(!profile)return;
      profile.captionStyle=captionStyle(project,profile);
      delete project.captionStyle;
      mark();drawPanel();renderFrame();status('Series caption defaults saved');
    }else if(key==='guides')showGuides($('framing-guides').hidden);
  }

  $('caption-file').addEventListener('change',async event=>{
    const file=event.target.files[0];
    event.target.value='';
    if(!file||exporting||sequenceLoading)return;
    const source=project;
    const ranges=captionImportTiming==='source'?[[0,timelineCapacity(project)]]:timelineRanges(project);
    try{
      if(file.size>250_000)throw new Error('Choose an SRT file under 250 KB.');
      const text=await file.text();
      if(project!==source||exporting||sequenceLoading)return;
      const imported=importSRT(text,ranges,id,fps);
      if(!imported.length)throw new Error('The SRT file has no captions in this scene.');
      appendCaptions(imported);status(imported.length+' captions imported');
    }catch(error){report(error);}
  });

  function timelineInspector(heading) {
    const clip=currentNle();
    if(!clip)return '';
    const name=clip.kind==='picture'?clip.item.name:clip.kind==='voice'?clip.item.text:clip.kind==='caption'?'Caption':'Scene score';
    const delivery=timelineRanges(project).reduce((total,[a,b])=>total+b-a,0);
    const media=clip.item.media,linked=clip.kind==='caption'&&clip.item.link;
    return heading('Timeline Clip Inspector',
      (media?.overlays?.length?'<label class="inline"><input type="checkbox" data-field="chunk-overlays" '+
        (media.overlaysEnabled===false?'':'checked')+'> Chunk FX overlays</label>':'')+
      '<p>'+escapeHTML(name)+' · '+clip.length+' frames</p>'+
      (clip.kind==='caption'?'<label>Caption text<textarea aria-label="Caption text" data-field="caption-text" rows="3" maxlength="450">'+
        escapeHTML(clip.item.text)+'</textarea></label>':'')+
      (linked?'<p>Linked to Dialogue · '+format(clip.start/fps)+' – '+format((clip.start+clip.length)/fps)+'</p>'+
        button('Detach from Dialogue','data-action="caption-detach"'):
      '<div class="group">'+field('Clip start (frame)','timeline-start',clip.start,0,(clip.kind==='caption'?timelineCapacity(project):timelineLimit)-clip.length,1)+
      field('Clip end (exclusive)','timeline-end',clip.start+clip.length,clip.start+1,clip.kind==='caption'?timelineCapacity(project):timelineLimit,1)+'</div>')+
      '<p>'+(clip.kind!=='picture'?'Source in · '+clip.inFrame+' frames · ':'')+
      'Delivery · '+format(delivery/fps)+'</p>'+
      '<div class="actions">'+button('Remove Clip','data-action="timeline-delete"')+
      button('Duplicate Clip','data-action="timeline-duplicate" '+(linked?'disabled':''))+
      button('Split at Playhead','data-action="timeline-split" '+(linked?'disabled':''))+
      (clip.kind==='music'?button('Open Score','data-tab="Music"'):'')+'</div>');
  }

  function detachBoardClip(next,clip){
    const block=next.storyboard?.blocks.find(block=>!block.detached&&(
      clip.kind==='voice'&&boardLineId(block.id)===clip.id||
      clip.kind==='picture'&&boardShotId(block.id)===clip.id));
    if(!block)return clip.id;
    const line=boardLineId(block.id),shot=boardShotId(block.id),lineCopy=id(),shotCopy=id();
    next.storyboard={...next.storyboard,blocks:next.storyboard.blocks.map(item=>item===block?{...item,detached:true}:item)};
    next.lines=next.lines.map(item=>item.id===line?{...item,id:lineCopy}:item);
    if(next.captions)next.captions=next.captions.map(cue=>cue.link?.id===line?
      {...cue,link:{...cue.link,id:lineCopy}}:cue);
    next.shots=next.shots.map(item=>item.id===shot?{...item,id:shotCopy}:item);
    return clip.kind==='voice'?lineCopy:shotCopy;
  }

  function duplicateStart(clip){
    const other=timelineClips(project).filter(item=>item.kind===clip.kind).sort((a,b)=>a.start-b.start);
    if(other.every(item=>frame+clip.length<=item.start||frame>=item.start+item.length))return frame;
    let start=clip.start+clip.length;
    for(const item of other){
      if(start<item.start+item.length&&start+clip.length>item.start)start=item.start+item.length;
    }
    if(start+clip.length>(clip.kind==='caption'?timelineCapacity(project):timelineLimit))throw new Error('The duplicate needs more space in this scene.');
    return start;
  }

  function canEditTimelineHistory(){
    return !exporting&&!sequenceLoading&&!sequencing()&&!directing()&&!resetPreview&&!resetCut&&!drag;
  }

  function updateTimelineHistoryControls(){
    const available=canEditTimelineHistory();
    $('timeline-undo').disabled=!available||!timelineUndo.length;
    $('timeline-redo').disabled=!available||!timelineRedo.length;
  }

  function clearTimelineHistory(){
    timelineUndo.length=0;timelineRedo.length=0;
    updateTimelineHistoryControls();
  }

  function editSelection(){return {selectedNle,shotId,lineId,frame};}

  function commitTimelineEdit(next){
    readProject(next);
    // Timeline helpers replace the fields they edit. Keep the original references
    // so history does not copy embedded media or unrelated mesh geometry.
    const keys=Object.keys(next).filter(key=>next[key]!==project[key]);
    if(!keys.length)return;
    timelineUndo.push({
      keys, selection:editSelection(),
      values:Object.fromEntries(keys.filter(key=>Object.prototype.hasOwnProperty.call(project,key)).map(key=>[key,project[key]]))
    });
    if(timelineUndo.length>40)timelineUndo.shift();
    timelineRedo.length=0;
    Object.assign(project,next);
    markProject();
  }

  function restoreTimelineEdit(operation){
    const [from,to]=operation==='undo'?[timelineUndo,timelineRedo]:[timelineRedo,timelineUndo];
    if(!canEditTimelineHistory()||!from.length)return;
    const {keys,values,selection}=from.pop();
    to.push({
      keys,selection:editSelection(),
      values:Object.fromEntries(keys.filter(key=>Object.prototype.hasOwnProperty.call(project,key)).map(key=>[key,project[key]]))
    });
    for(const key of keys){
      if(Object.prototype.hasOwnProperty.call(values,key))project[key]=values[key];
      else delete project[key];
    }
    stop();
    ({selectedNle,shotId,lineId,frame}=selection);
    markProject();redraw();
  }

  function editTimeline(operation,at,clip=currentNle()){
    if(!clip||exporting||sequenceLoading||directing()||sequencing())return;
    if(clip.kind==='caption'&&clip.item.link&&operation!=='delete'){
      throw new Error('Detach the caption from Dialogue to edit its timing.');
    }
    if(operation==='split'&&(at<=clip.start||at>=clip.start+clip.length)){
      throw new Error('Place the playhead inside the selected clip to split it.');
    }
    if(operation==='duplicate'||operation==='split'){
      const count=clip.kind==='picture'?(clip.item.media?project.shots.length:project.shots.filter(shot=>!shot.media).length):clip.kind==='voice'?project.lines.length:clip.kind==='caption'?(project.captions?.length??0):scoreTrack(project).length;
      if(count>=(clip.kind==='voice'?80:clip.kind==='caption'?captionLimit:clip.item.media?288:48))throw new Error('This track has reached its clip limit.');
    }
    const next=clip.kind==='caption'?{...project}:{...project,timelineEdited:true};
    const duplicate=operation==='duplicate',split=operation==='split';
    const placement=duplicate?{...clip,start:duplicateStart(clip)}:
      operation==='delete'||split?clip:adjustedRange(project,clip,operation,at,clip.kind==='caption'?timelineCapacity(project):timelineLimit);
    if((operation==='move'||operation==='left'||operation==='right')
      &&placement.start===clip.start&&placement.length===clip.length)return;
    const end=duplicate||operation==='move'||operation==='right'?placement.start+placement.length:0;
    if(clip.kind==='picture'||end>timelineCapacity(project))freezePicture(next);
    if(end>timelineCapacity(project)){
      if(project.music&&!project.scoreClips)next.scoreClips=scoreTrack(project);
      next.duration=end/fps;
    }
    const key=duplicate?clip.id:detachBoardClip(next,clip);
    const original={...clip,id:key,item:clip.kind==='picture'?next.shots.find(item=>item.id===key):
      clip.kind==='voice'?next.lines.find(item=>item.id===key):clip.item};
    let selected=key;
    if(operation==='delete')removeTimelineClip(next,original);
    else if(split){
      const length=at-clip.start;
      writeRange(next,{...original,length});
      selected=id();
      writeRange(next,{...original,start:at,length:clip.length-length,inFrame:clip.inFrame+length},selected);
    }else{
      if(duplicate)selected=id();
      writeRange(next,{...original,start:placement.start,length:placement.length,inFrame:placement.inFrame},selected);
    }
    if(clip.kind==='voice'&&next.captions&&(duplicate||split||operation==='delete')){
      next.captions=editDialogueCaptions(next.captions,key,selected,operation,clip.inFrame+at-clip.start,id);
    }
    commitTimelineEdit(next);
    stop();
    if(operation==='delete'){
      selectedNle=null;
      if(clip.kind==='picture')shotId=project.shots[0]?.id;
      if(clip.kind==='voice')lineId=project.lines[0]?.id;
      redraw();lanes.focus({preventScroll:true});
    }else selectNle(clip.kind,selected,false);
  }

  function addScoreClip(){
    const next={...project,timelineEdited:true};
    const start=frame,length=Math.min(Math.round(240/project.bpm*fps),timelineLimit-start);
    if(length<1||scoreTrack(project).length>=48)throw new Error('There is no space for another score clip.');
    const end=start+length;
    if(end>timelineCapacity(project)){
      freezePicture(next);
      if(project.music&&!project.scoreClips)next.scoreClips=scoreTrack(project);
      next.duration=end/fps;
    }
    const clipId=id();
    writeRange(next,{kind:'music',id:clipId,start,length,inFrame:start});
    commitTimelineEdit(next);
    selectNle('music',clipId,false);
  }

  lanes.tabIndex=-1;
  lanes.addEventListener('pointerdown',e=>{
    if(exporting||drag||e.button!==0)return;
    if(e.target.closest('.ruler .track')) {
      stop();lanes.setPointerCapture(e.pointerId);scrubTimeline(e);
      return;
    }
    const node=e.target.closest('[data-nle]');
    if(!node||node.hasAttribute('data-caption-linked'))return;
    const clip=timelineClips(project).find(item=>item.kind===node.dataset.nle&&item.id===node.dataset.nleId);
    if(!clip)return;
    drag={pointer:e.pointerId,clip,node,operation:e.target.closest('[data-trim]')?.dataset.trim??'move',
      x:e.clientX,preview:null};
  });
  lanes.addEventListener('pointermove',e=>{
    if(!drag||drag.pointer!==e.pointerId) {
      if(lanes.hasPointerCapture(e.pointerId))scrubTimeline(e);
      return;
    }
    const delta=e.clientX-drag.x;
    if(drag.preview===null&&Math.abs(delta)<4)return;
    if(!lanes.hasPointerCapture(e.pointerId)){stop();lanes.setPointerCapture(e.pointerId);}
    const {clip,operation,node}=drag;
    const capacity=frameCount(),pixels=rulerBox().width/capacity;
    if(!pixels)return;
    const origin=operation==='right'?clip.start+clip.length:clip.start;
    let proposed=Math.round(origin+delta/pixels);
    if($('snap').getAttribute('aria-pressed')==='true'){
      const targets=[0,frame,capacity,...timelineClips(project).filter(item=>item.kind!==clip.kind||item.id!==clip.id)
        .flatMap(item=>[item.start,item.start+item.length])];
      if(clip.kind==='caption'){
        const beat=60*fps/project.bpm;
        const scores=scoreTrack(project);
        for(const span of scores.length?scores:[{start:0,inFrame:0,length:capacity}]){
          const origin=span.start-span.inFrame;
          for(let n=Math.ceil(span.inFrame/beat);origin+n*beat<span.start+span.length;n++)targets.push(Math.round(origin+n*beat));
        }
      }
      const options=operation==='move'?targets.flatMap(at=>[at,at-clip.length]):targets;
      const nearest=options.reduce((best,value)=>Math.abs(value-proposed)<Math.abs(best-proposed)?value:best,Infinity);
      if(Math.abs(nearest-proposed)*pixels<=7)proposed=nearest;
    }
    const next=adjustedRange(project,clip,operation,proposed);
    drag.preview=operation==='right'?next.start+next.length:next.start;
    node.style.left=next.start/capacity*100+'%';
    node.style.width=next.length/capacity*100+'%';
    node.classList.add('editing');
    const marker=lanes.querySelector('.edit-marker');
    marker.hidden=false;
    marker.textContent=format(drag.preview/fps);
    marker.style.left=`calc(var(--lane-label) + (100% - var(--lane-label) - var(--lane-inset)) * ${drag.preview/capacity})`;
  });
  function finishTimelineEdit(e) {
    if(!drag||drag.pointer!==e.pointerId)return;
    const edit=drag;drag=null;
    if(edit.preview===null)return;
    timeline();seek(displayFrame());
    if(e.type!=='pointerup'||exporting)return;
    try{
      editTimeline(edit.operation,edit.preview,edit.clip);
      if(!currentNle())selectNle(edit.clip.kind,edit.clip.id,false);
    }catch(error){report(error);}
  }
  window.addEventListener('pointerup',finishTimelineEdit);
  window.addEventListener('pointercancel',finishTimelineEdit);
  lanes.addEventListener('lostpointercapture',finishTimelineEdit);
  function showGuides(show) {
    $('framing-guides').hidden=!show;
    $('guides').setAttribute('aria-pressed',String(show));
    renderFrame();
  }
  $('guides').addEventListener('click',()=>showGuides($('framing-guides').hidden));
  $('attention-diagnostics').addEventListener('click',event=>{
    const button=event.currentTarget;
    button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
    renderFrame();
  });

  function applyPreferences(preferences) {
    if(typeof preferences?.showGuides==='boolean')showGuides(preferences.showGuides);
    if(typeof preferences?.snapTimeline==='boolean')$('snap').setAttribute('aria-pressed',String(preferences.snapTimeline));
    if([540,720,1080].includes(preferences?.exportHeight))exportHeight=preferences.exportHeight;
  }
  const transportKeys={ArrowLeft:'back',ArrowRight:'forward',ArrowUp:'previous-cut',ArrowDown:'next-cut'};
  const textEditing=element=>element?.isContentEditable||element?.matches?.(
    'textarea,input:not([type]),input[type=text],input[type=search],input[type=url],input[type=email],input[type=tel],input[type=password],input[type=number]'
  );
  function editHistory(operation){
    if(!$('mesh-workspace').hidden)meshWorkspace?.editHistory(operation);
    else if(!document.querySelector('[aria-modal="true"]:not([hidden])'))restoreTimelineEdit(operation);
  }
  for(const operation of ['undo','redo']){
    $('timeline-'+operation).addEventListener('click',()=>editHistory(operation));
  }
  document.addEventListener('keyup',e=>releaseLive('k'+e.key.toLowerCase()));
  document.addEventListener('keydown',e=>{
    if($('lom-browser')?.hasAttribute('open'))return;
    if(humanWorkshop?.isOpen()||motionWorkshop?.isOpen()||effectsWorkshop?.isOpen())return;
    if(tab==='Music'&&!e.defaultPrevented&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.target.closest('input,select,textarea,[contenteditable]')){
      const index='awsedftgyhujk'.indexOf(e.key.toLowerCase());if(index>=0&&e.key.length===1&&musicPane==='performance'){e.preventDefault();if(!e.repeat)pressLive('k'+e.key.toLowerCase(),(musicKeyboardOctave+1)*12+index);return;}
    }
    if(!e.defaultPrevented&&!e.altKey&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!textEditing(e.target)){
      e.preventDefault();
      if(!e.repeat){if(tab==='Music')musicAction(e.shiftKey?'music-redo':'music-undo').catch(report);else editHistory(e.shiftKey?'redo':'undo');}
      return;
    }
    if(preparingPortrait||!$('mesh-workspace').hidden||!$('university-workspace').hidden||e.defaultPrevented||e.altKey||e.shiftKey||
      e.target.closest('input,select,textarea,[contenteditable]'))return;
    if(currentNle()&&!exporting){
      const command=(e.metaKey||e.ctrlKey)
        ?({d:'duplicate',b:'split'})[e.key.toLowerCase()]
        :['Backspace','Delete'].includes(e.key)?'delete':null;
      if(command){
        e.preventDefault();
        if(!e.repeat){try{editTimeline(command,frame);}catch(error){report(error);}}
        return;
      }
    }
    if(e.ctrlKey||e.metaKey)return;
    if(e.code==='Space'&&!e.target.closest('button,a')) {
      e.preventDefault();
      if(!e.repeat)(tab==='Music'?musicAction(musicPane==='beat'?'rhythm-preview':musicPlayback?'stop':'play'):play()).catch(report);
    } else if(transportKeys[e.key]) {
      e.preventDefault();navigate(transportKeys[e.key]);
    }
  });
  $('open').addEventListener('click',()=>$('project-file').click());
  $('import').addEventListener('click',()=>$('blend-file').click());
  $('save').addEventListener('click',async()=>{
    if(resetActive&&(creative.hasPreview()||resetCut)){status('Apply or discard the preview first.',true);return;}
    try{
      if(sequencing()){
        if(lomSequence){const record=await lomSequence.flush(true);status('Sequence saved locally · revision '+record.revision);return;}
        const current=sequence;
        const blob=sequenceBlob(readSequence(current));
        if(await download(blob,cleanName(current.title)+'.ltkcut')){
          if(sequence===current)sequenceDirty=false;
          status('Sequence saved');
        }
        return;
      }
      await saveStudioProject();
    }catch(error){report(error);}
  });
  $('series-import-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||exporting)return;
    try{
      if(file.size>documentBytes)throw new Error('The workspace exceeds 96 MB.');
      const next=readSeries(JSON.parse(await file.text()));
      if(series.episodes.length&&!confirm('Replace the current series workspace?'))return;
      await lomSeries?.bind(next);series=next;seriesSelection=0;drawPlanInspector();status('Series workspace opened');
    }catch(error){report(error);}
  });
  $('vault-plane-file').addEventListener('change',async e=>{
    const f=e.target.files[0],pending=pendingCinemaPlane;pendingCinemaPlane=null;e.target.value='';
    if(!f||!pending||pending.cut!==sequence||exporting||sequenceLoading)return;
    try{
      if(f.size>2_900_000||!['image/png','image/jpeg','image/webp'].includes(f.type))throw Error('Choose a PNG, JPEG or WebP plane under 2.9 MB.');
      const image=await toData(f),current=sequence.clips.find(c=>c.id===pending.clip);
      if(!current||sequence!==pending.cut)return;
      const scene=JSON.parse(JSON.stringify(current.scene)),card=scene.motionGraphics.cards[0];
      if(pending.index<0)card.planes.push({id:'plane-'+id(),image,x:.5,y:.5,width:1,height:1,depth:1.25,performance:[{at:0,opacity:1,scale:1,offsetY:0},{at:card.seconds,opacity:1,scale:1,offsetY:0}]});
      else card.planes[pending.index].image=image;
      readProject(scene);await loadMotionGraphics(scene.motionGraphics);
      if(sequence!==pending.cut||exporting)return;
      sequenceChanged(readSequence({...sequence,clips:sequence.clips.map(c=>c.id===current.id?{...c,scene}:c)}),current.id,true);
    }catch(error){report(error);}
  });
  $('vault-rig-file').addEventListener('change',async e=>{
    const f=e.target.files[0],pending=pendingCinemaPlane;pendingCinemaPlane=null;e.target.value='';if(!f||!pending?.rig||pending.cut!==sequence||exporting||sequenceLoading)return;
    try{if(f.size>18e6)throw Error('Choose a portable character rig under 18 MB.');
      const rig=validateChibiRig(JSON.parse(await f.text())),current=sequence.clips.find(c=>c.id===pending.clip);
      if(!current||sequence!==pending.cut)return;
      const scene=JSON.parse(JSON.stringify(current.scene)),card=scene.motionGraphics.cards[0],p=card.planes[pending.index];p.characterRig=rig;
      if(p.rigAnchor&&!rig.bones.some(b=>b.name===p.rigAnchor.bone))delete p.rigAnchor;
      readProject(scene);await loadMotionGraphics(scene.motionGraphics);if(sequence!==pending.cut||exporting)return;
      sequenceChanged(readSequence({...sequence,clips:sequence.clips.map(c=>c.id===current.id?{...c,scene}:c)}),current.id,true);
    }catch(error){report(error);}
  });
  $('vault-master-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file||exporting||sequenceLoading)return;
    if((dirty||sequenceDirty)&&!confirm('Create a new music video and leave the current unsaved workspace?'))return;
    const source=project,revision=projectRevision,cut=sequence;
    status('Building eight editable music-video scenes and measuring bass attacks…');
    try{
      stop();const next=await buildVaultToHorizon(file);
      if(project!==source||projectRevision!==revision||sequence!==cut||exporting||sequenceLoading)throw Error('Workspace changed during music-video preparation.');
      await openSequence(next);status('Vault to Horizon · eight editable shots · original stereo master');
      const a=next.clips[0].scene.musicSession.sources[0];
      try{await labelRequest({action:'save',title:a.title,duration:a.duration,kind:'master',data:a.data,peaks:a.peaks??[]});labelLoaded=false;}
      catch(error){status('Video created; local music-label save failed: '+error.message,true);}
    }catch(error){report(error);}
  });
  $('sequence-scenes-file').addEventListener('change',async e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(!files.length||exporting||sequenceLoading)return;
    if(files.length+sequence.clips.length>editLimits(sequence).clips){report(new Error('This edit exceeds its scene limit.'));return;}
    if(files.reduce((total,file)=>total+file.size,0)>documentBytes){report(new Error('Choose scenes totaling at most 96 MB.'));return;}
    sequenceLoading=true;
    try{
      const original=sequence;
      const scenes=[];
      for(const file of files)scenes.push(readProject(JSON.parse(await file.text())));
      if(exporting||original!==sequence)return;
      const {next,added}=appendScenes(scenes);
      await loadWorkspaceArt(project,next);
      tab='Sequence';sequenceChanged(next,added[0].id);
    }catch(error){report(error);}
    finally{sequenceLoading=false;}
  });
  $('chibi-image-file').addEventListener('change',async e=>{
    const file=e.target.files[0],current=project,revision=projectRevision;e.target.value='';
    if(!file||chibiBusy||exporting||sequenceLoading)return;
    chibiBusy=true;status('Separating character artwork locally…');
    try{
      const art=await portraitFile(file);
      const result=await api('character/chibirig',JSON.stringify({art,matte:chibiMatte})).then(r=>r.json());
      if(current===project&&revision===projectRevision&&!exporting)await addChibi(result,file.name.replace(/\.[^.]+$/,'').slice(0,55)||'Image character');
    }catch(error){report(error);}finally{chibiBusy=false;drawPanel();}
  });
  $('chibi-rig-folder').addEventListener('change',async e=>{
    const files=[...e.target.files],current=project,revision=projectRevision;e.target.value='';
    if(!files.length||chibiBusy||exporting||sequenceLoading)return;
    chibiBusy=true;
    try{
      const result=await importChibiDirectory(files,toData);
      if(current===project&&revision===projectRevision&&!exporting)await addChibi(result,'Imported rig');
    }catch(error){report(error);}finally{chibiBusy=false;drawPanel();}
  });
  $('character-portrait-file').addEventListener('change',async e=>{
    const file=e.target.files[0], layered=artworkImport;e.target.value='';artworkImport=false;
    if(!file||exporting||sequenceLoading)return;
    try{
      const current=project, revision=projectRevision, art=await portraitFile(file);
      if(exporting||project!==current||revision!==projectRevision)return;
      const prepared=layered
        ?(hasCutout(await loadPortrait(art))?{art}:await preparePortrait(art))
        :await importPortrait(art,current,revision);
      if(!prepared||exporting||project!==current||revision!==projectRevision)return;
      const base=file.name.replace(/\.[^.]+$/,'').trim().slice(0,100);
      const name=!base||/^unnamed$/i.test(base)?'New character':base;
      await installCharacter({...createCharacter(id(),name,prepared.art),...prepared,
        ...(layered?{layerMode:'depth'}:{})},layered?'Artwork':'Rig');
    }catch(error){report(error);}
  });
  for(const [element,recovery] of [['utterance-file',false],['take-manifest-file',true]]){
    $(element).addEventListener('change',async e=>{
      const file=e.target.files[0], current=project, revision=projectRevision, selected=selectedLine();e.target.value='';
      if(!file||exporting)return;
      try{
        if(file.size>(recovery?30_000_000:1_000_000))throw new Error('The dialogue file is too large.');
        const payload=JSON.parse(await file.text());
        const result=recovery?await recoverTake(payload):await api('utterance/validate',JSON.stringify({graph:payload})).then(r=>r.json());
        if(project!==current||projectRevision!==revision||exporting)return;
        if(recovery){recoveryTake(selected,result);return;}
        const transcript=result.transcript, actor=selectedActor();
        if(!selected&&!actor)throw new Error('Add a cast member before importing dialogue.');
        const draft=selected?{...selected}:{id:id(),actor:actor.id,start:time(),text:transcript,takes:[],active:null};
        if(draft.utterance&&!confirm('Replace the current utterance graph?'))return;
        draft.utterance=result.graph;draft.text=transcript;
        const lines=selected?project.lines.map(line=>line===selected?draft:line):[...project.lines,draft];
        readProject({...project,lines});
        project.lines=lines;lineId=draft.id;utterancePart=0;utteranceMark=0;
        stop();mark();switchTab('Voice');redraw();status(recovery?'Pinned take recovered':'Utterance graph imported');
      }catch(error){report(error);}
    });
  }
  $('editorial-file').addEventListener('change',async e=>{
    const file=e.target.files[0],previous=sequence;e.target.value='';
    if(!file||exporting||sequenceLoading)return;
    try{
      if(file.size>2_000_000)throw new Error('Choose an editorial file up to 2 MB.');
      const kind=file.name.split('.').pop().toLowerCase(), source=await file.text();
      if(previous!==sequence||exporting)return;
      const cut=readSequence(importEditorial(source,kind,sequence,id));
      if(sequenceDirty&&!confirm('Apply this edit and replace the unsaved sequence?'))return;
      await openSequence(cut);sequenceDirty=true;lomSequence?.changed();status('Editorial cut applied · save the sequence');
    }catch(error){report(error);}
  });
  $('rig-motion-file').addEventListener('change',async e=>{
    const file=e.target.files[0], object=selectedObject3D(), current=project;e.target.value='';
    if(!file||!object?.rig||exporting)return;
    try{
      if(file.size>2_000_000)throw new Error('Choose a rig motion up to 2 MB.');
      const document=JSON.parse(await file.text());
      if(project!==current||object!==selectedObject3D()||exporting)return;
      editRig(({draft,rig,state})=>{
        const mapping=state.mapping.trim()?JSON.parse(state.mapping):{};
        if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))throw new Error('Use a JSON object for joint names.');
        rig.clips.push(retargetMotion(rig,document,mapping));draft.clip=rig.clips.length-1;draft.clipStart=time();
      });
      status('Motion retargeted to all required joints');
    }catch(error){report(error);}
  });
  for(const [idName,depth] of [['relief-photo-file',false],['relief-depth-file',true]]){
    $(idName).addEventListener('change',async e=>{
      const file=e.target.files[0],current=project,object=selectedObject3D();e.target.value='';
      if(!file||exporting)return;
      try{
        if(file.size>2_000_000)throw new Error('Choose a photo or depth map up to 2 MB.');
        const url=await toData(file);
        if(!textureURL(url))throw new Error('Choose a PNG, JPEG or WebP image.');
        const image=await loadPortrait(url);
        if(image.naturalWidth>4096||image.naturalHeight>4096)throw new Error('Choose an image up to 4096 pixels a side.');
        if(depth){
          const samples=await depthSamples(url);
          if(current!==project||exporting||object!==selectedObject3D())return;
          editRig(({part})=>{
            const morph=part.morphs?.find(item=>item.name===reliefMorph);
            if(!morph||morph.deltas.length!==samples.length)throw new Error('Select an unmodified Studio photo relief surface.');
            morph.deltas=samples.map(value=>[0,0,value*.45]);
          });
          status('Depth map fitted to the photo');
        }else{
          const rig=reliefMesh(image.naturalWidth/image.naturalHeight);
          const name=file.name.replace(/\.[^.]+$/,'').slice(0,100)||'Photo relief';
          const next={...newObject3D('character',id(),name),rig,baseMap:url,
            color:'#ffffff',width:2,height:2,depth:1,morphWeights:{[reliefMorph]:.35},clip:-1};
          await loadStageTextures({objects:[next]});
          if(current!==project||exporting)return;
          addObject3D(next);status('Editable photo relief added');
        }
      }catch(error){report(error);}
    });
  }
  $('gobo-file').addEventListener('change',async e=>{
    const file=e.target.files[0],current=project;e.target.value='';
    if(!file||!project.stage3d||exporting)return;
    try{
      if(file.size>2_000_000)throw new Error('Choose a gobo image up to 2 MB.');
      const url=await toData(file);
      if(!textureURL(url))throw new Error('Choose a PNG, JPEG or WebP gobo image.');
      await loadStageTextures({goboImage:url});
      if(current!==project||exporting)return;
      Object.assign(project.stage3d,{goboImage:url,gobo:'image'});stop();mark();redraw();
    }catch(error){report(error);}
  });
  for(const format of ['GLB','USDZ']){
    $(format.toLowerCase()+'-file').addEventListener('change',async event=>{
      const file=event.target.files[0],current=project;event.target.value='';
      if(!file||exporting||sequenceLoading)return;
      try{
        const size=format==='USDZ'?24:8;
        if(file.size>size*1_000_000)throw new Error(`Choose a ${format} up to ${size} MB.`);
        const rig=format==='USDZ'?(await api('asset/usdz',file).then(response=>response.json())).rig:
          parseGLB(await file.arrayBuffer());
        validateRig(rig);
        const name=file.name.replace(/\.(glb|usdz)$/i,'').trim().slice(0,100)||'Imported asset';
        const object={...newObject3D('character',id(),name),rig,clip:rig.clips.length?0:-1,
          assetFormat:format,performer:format==='GLB',color:'#ffffff',width:1.72,height:1.72,depth:1.72};
        await loadStageTextures({objects:[object]});
        if(current!==project||exporting)return;
        addObject3D(object);
        switchTab('3D');status(name+' imported into the 3D stage');
      }catch(error){report(error);}
    });
  }
  $('material-file').addEventListener('change',async e=>{
    const file=e.target.files[0],target=materialTarget;e.target.value='';materialTarget=null;
    if(!file||!target||exporting||sequenceLoading)return;
    try{
      if(file.size>2_000_000)throw new Error('Choose a material image up to 2 MB.');
      const url=await toData(file);
      if(!textureURL(url))throw new Error('Choose a PNG, JPEG or WebP material image.');
      await loadStageTextures({objects:[{[target.map]:url}]});
      if(target.project!==project||!project.stage3d.objects.includes(target.object)||exporting)return;
      target.object[target.map]=url;stop();mark();redraw();
    }catch(error){report(error);}
  });
  for(const [kind,property,read] of [['bible','showBible',readBible],['pack','productionPack',readPack]]){
    $(kind+'-import-file').addEventListener('change',async e=>{
      const file=e.target.files[0],current=project;e.target.value='';
      if(!file||exporting||sequenceLoading)return;
      try{
        if(file.size>1_000_000)throw new Error('Choose a production JSON file up to 1 MB.');
        const document=JSON.parse(await file.text());
        if(current!==project||exporting)return;
        const item=kind==='bible'?resolveBible(document,catalog?.bibles??[]):read(document);
        if(project[property]&&!confirm('Replace the current '+(kind==='bible'?'show bible':'production pack')+'?'))return;
        project[property]=item;productionReels=[];bibleEpisode=0;packSegment=0;mark();drawPlanInspector();
      }catch(error){report(error);}
    });
  }
  $('obj-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||exporting||sequenceLoading)return;
    try{
      if(file.size>4_000_000)throw new Error('Choose an OBJ file under 4 MB.');
      const current=project, source=await file.text();
      if(project!==current||exporting)return;
      const name=file.name.replace(/\.obj$/i,'').trim().slice(0,100)||'Imported mesh';
      const geometry=parseOBJ(source);
      addObject3D({...newObject3D('mesh',id(),name),geometry,assetFormat:'OBJ'});
      switchTab('3D');status(name+' imported into the 3D stage');
    }catch(error){report(error);}
  });
  for(const [element,video] of [['cutout-motion-file',false],['pose-video-file',true]]){
    $(element).addEventListener('change',async e=>{
      const file=e.target.files[0],current=project,actor=selectedActor(),revision=projectRevision,at=time();e.target.value='';
      if(!file||!actor||exporting)return;
      try{
        if(file.size>(video?100_000_000:2_000_000))throw new Error('The performance file exceeds this tool’s size limit.');
        let document;
        if(video){
          status('Tracking a local video with Apple Vision…');
          document=captureCutout(await api('pose-capture',file).then(response=>response.json()));
        }else{
          const source=JSON.parse(await file.text());
          document=source.frames?captureCutout(source):source;
        }
        if(project!==current||projectRevision!==revision||exporting)return;
        placeCutoutMotion(actor,document,at);
      }catch(error){report(error);}
    });
  }
  $('artwork-mask-file').addEventListener('change',async e=>{
    const file=e.target.files[0],current=project,actor=selectedActor(),role=artworkRole;e.target.value='';
    const layer=actor?.layers?.[role];
    if(!file||!layer||exporting)return;
    try{
      const mask=await portraitFile(file);
      if(current!==project||actor.layers[role]!==layer||exporting)return;
      const image=await loadPortrait(mask);
      const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
      const paint=canvas.getContext('2d');paint.drawImage(image,0,0);
      const pixels=paint.getImageData(0,0,canvas.width,canvas.height);
      for(let i=0;i<pixels.data.length;i+=4)pixels.data[i+3]*=(.2126*pixels.data[i]+.7152*pixels.data[i+1]+.0722*pixels.data[i+2])/255;
      paint.putImageData(pixels,0,0);
      const encoded=canvas.toDataURL('image/png'),layers={...actor.layers,[role]:{...layer,mask:encoded}};
      await loadWorkspaceArt({...current,actors:current.actors.map(item=>item===actor?{...actor,layers}:item)});
      if(current!==project||actor.layers[role]!==layer||exporting){await loadWorkspaceArt();return;}
      actor.layers=layers;stop();mark();redraw();status('Wardrobe mask loaded');
    }catch(error){report(error);}
  });
  $('artwork-layer-file').addEventListener('change',async e=>{
    const file=e.target.files[0], actor=selectedActor(), role=artworkRole;e.target.value='';
    if(!file||!actor||exporting||sequenceLoading)return;
    const current=project, revision=projectRevision;
    try{
      const art=await portraitFile(file);
      if(!hasCutout(await loadPortrait(art)))throw new Error('Use a transparent PNG or WebP for each artwork layer.');
      if(current!==project||revision!==projectRevision||exporting)return;
      const layers={...actor.layers,[role]:{x:0,y:0,opacity:1,depth:defaultDepth(role),...actor.layers?.[role],art}};
      if(actor.modelGuide?.schema==='character-wish-rig/1'){
        if(!actor.layers[role])throw new Error('Add a new semantic region in the character builder before replacing its artwork.');
        if(actor.layers[role].controlOnly)throw new Error('Map visible artwork for this control in the character builder first.');
        readProject({...current,actors:current.actors.map(item=>item===actor?{...actor,layers}:item)});
      }
      await loadWorkspaceArt({...current,actors:current.actors.map(item=>item===actor?{...actor,layers}:item)});
      if(current!==project||revision!==projectRevision||exporting){await loadWorkspaceArt();return;}
      actor.layers=layers;stop();mark();redraw();status(artworkRoles[role]+' layer ready');
    }catch(error){report(error);}
  });
  $('character-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file||exporting||sequenceLoading)return;
    try{
      if(file.size>documentBytes)throw new Error('Choose a character file under 96 MB.');
      const current=project, source=JSON.parse(await file.text());
      if(exporting||project!==current)return;
      await installCharacter(openCharacterFile(source,id()));
    }catch(error){report(error);}
  });
  $('project-file').addEventListener('change',e=>{
    const file=e.target.files[0];e.target.value='';if(file)openProject(file).catch(report);
  });
  $('blend-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{
      if(exporting)throw new Error('Wait for the current export to finish.');
      if(!caps.blender)throw new Error('Install Blender to import legacy .blend files.');
      status('Reading Blender scene locally…');
      const info=await api('import',file).then(r=>r.json());
      project.blend=info;
      const match=info.objects.find(o=>o.name===info.activeCamera&&o.camera);
      if(match)selectedShot().focal=clamp(match.camera.lens,14,135);
      mark();tab='Import';redraw();status(`Imported ${info.objects.length} objects · source layout saved with project`);
    }catch(error){report(error);}
  });
  queueAction('queue-load').catch(report);
  $('export').addEventListener('click',()=>exportCut().catch(report));
  $('cancel').addEventListener('click',()=>{canceled=true;});
  window.addEventListener('pointerdown',()=>publishIntelligenceActivity(true),{capture:true,passive:true});
  window.addEventListener('pointermove',event=>{if(event.buttons)publishIntelligenceActivity(true);},{capture:true,passive:true});
  window.addEventListener('keydown',()=>publishIntelligenceActivity(true),{capture:true,passive:true});
  setInterval(publishIntelligenceActivity,2000);
  window.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushObjects().catch(report);});
  window.addEventListener('beforeunload',e=>{if(dirty||sequenceDirty||(lomSeries&&lomSeries.generation!==lomSeries.saved)){e.preventDefault();e.returnValue='';}});
  await loadArt(project);
  const nativePreview=$('metal-preview');
  nativePreview.addEventListener('click',()=>{if(creatorMode)changeCreatorMode('manual');});
  metalPreview=createMetalPreview(canvas,nativePreview,renderFrame);
  redraw();status('Local workspace ready');
  applyPreferences(window.lightekPreferences);
  window.lightekSetPreferences=applyPreferences;

  const showTab=name=>()=>switchTab(name);
  function voiceAction(key) {
    return ()=>{
      switchTab('Voice');
      if(!selectedLine())throw new Error('Add a dialogue clip first.');
      if(key==='align'&&(!caps.rhubarb||!activeTake(selectedLine()))) {
        throw new Error('Choose a WAV take and install Rhubarb to align dialogue.');
      }
      return action(key);
    };
  }
  const blenderInstaller=blenderSetup({api,changed:async result=>{
    caps.blender=result.blender;
    if(tab==='Chunks')await refreshChunkSettings();
  }});
  const setup=dependencySetup({api,capabilities:caps,escapeHTML,changed:drawPanel,onError:report});
  if(caps.nativeUSDZ&&!resetActive)setup.firstRun().catch(report);
  const nativeCommands=new Map([
    ['setup',()=>setup.open()],
    ['blender-setup',()=>blenderInstaller.open()],
    ['metal-performance',async()=>{
      const sample=metalPreview?.performanceReport();
      if(!sample)throw new Error('Enable Metal preview in a 3D scene and play or scrub before saving performance readings.');
      const bridge=(await chunkRequest('settings',{})).bridge;
      sample.bridgeMode=bridge?.state==='ready'?'bridge':bridge?.state==='standalone'?'standalone':'unverified';
      await download(new Blob([JSON.stringify(sample,null,2)],{type:'application/json'}),'Lightek-Metal-Performance.json');
    }],
    ['3d-usdz',()=>{switchTab('3D');return stage3DAction('3d-usdz');}],
    ...['new','import','fit','prepare'].map(key=>['character-'+key,()=>{switchTab('Rig');return characterAction('character-'+key);}]),
    ['stage3d',showTab('3D')],
    ['production-catalog',()=>planAction('catalog')],
    ['render-queue',()=>{switchTab('Queue');return queueAction('queue-load');}],
    ['queue-shot',()=>{
      const clip=pictureTrack(project).find(item=>item.id===selectedShot().id);
      if(!clip)throw new Error('Select a Picture clip to queue its frame range.');
      renderSource='scene';reviewStart=clip.start;reviewEnd=clip.start+clip.length;
      switchTab('Queue');return queueAction('queue-add');
    }],
    ['3d-gobo',()=>{switchTab('3D');if(!using3D())stage3DAction('3d-toggle');
      $('panel').querySelector('[data-field="3d-stage-gobo"]').focus();}],
    ['head-new',()=>action('head-new')],['nose-new',()=>action('nose-new')],['mesh-new',()=>action('mesh-new')],['mesh-edit',()=>{switchTab('3D');return action('mesh-edit');}],
    ['3d-import',()=>{switchTab('3D');return stage3DAction('3d-import');}],
    ['3d-character',()=>{switchTab('3D');return stage3DAction('3d-character');}],
    ['3d-dailies',()=>{switchTab('3D');return stage3DAction('3d-dailies');}],
    ['3d-sign',()=>{switchTab('3D');return stage3DAction('3d-sign');}],
    ['artwork',showTab('Artwork')],
    ['artwork-root',()=>{switchTab('Artwork');return artworkAction('artwork-root');}],
    ['artwork-illustrated',()=>{switchTab('Artwork');$('panel').querySelector('[data-field=artwork-base]').focus();}],
    ['character-mark',()=>{switchTab('Artwork');return characterAction('character-mark');}],
    ['voice-rack',showTab('Voice FX')],['nevaeh',showTab('Nevaeh')],['storyboard',showTab('Storyboard')],['chunk-queue',showTab('Chunks')],['series-bible',showTab('Bible')],
    ['sequence',showTab('Sequence')],
    ...['add','import','new'].map(key=>['sequence-'+key,()=>{switchTab('Sequence');return sequenceAction('sequence-'+key);}]),
    ['ident-create',()=>action('ident-create')],['ident-approved',()=>action('ident-approved')],['creator',openCreative],['new',newProject],['new-scene',newDialogueScene],['sample',openSample],['open',()=>$('open').click()],['save',()=>$('save').click()],
    ['import',()=>$('import').click()],['rig',showTab('Rig')],['set',showTab('Set')],
    ['camera',showTab('Camera')],['voice',showTab('Voice')],['music',showTab('Music')],
    ['university',()=>action('university')],['university-labs',()=>action('university-labs')],['cloud-workspaces',()=>action('cloud-workspaces')],['captions',showTab('Captions')],['guides',()=>$('guides').click()],['add-line',()=>{switchTab('Voice');return action('add-line');}],
    ['generate',voiceAction('voice')],['align',voiceAction('align')],
    ['loop',()=>{if(tab!=='Music')switchTab('Music');return playBeat();}],
    ['score-wav',()=>action('bounce-score')],['mix-wav',()=>action('bounce')],
    ...['build','open','save','import'].map(key=>['set-'+key,()=>{switchTab('Set');return setAction('set-'+key);}]),
    ['weather',()=>{switchTab('Set');$('panel').querySelector('[data-field=weather-kind]').focus();}],
    ['lighting',showTab('Light')],
    ['practical',()=>{switchTab('Light');$('panel').querySelector('[data-field=practical-enabled]').focus();}],
    ['rack-focus',()=>{switchTab('Camera');$('focus-heading').focus();}],
    ['apply-lens',()=>{switchTab('Camera');$('panel').querySelector('[data-field=lens-profile]').focus();}],
    ['key-pose',()=>{switchTab('Rig');return action('key-pose');}],
    ['add-title',()=>{switchTab('Finish');return action('add-title');}],
    ['add-cut',()=>{switchTab('Camera');return action('add-cut');}],['export',exportCut],
    ...['new','import','export','refresh','notes','focus','block'].map(key=>['plan-'+key,()=>planAction(key)])
  ]);
  nativeCommands.set('character-modular-new',()=>characterAction('character-modular-new'));
  nativeCommands.set('legacy-glamour-workshop',()=>characterAction('character-glam-new'));
  nativeCommands.set('legacy-procedural-workshop',()=>characterAction('character-legacy-procedural'));
  window.lightekNativeCommand=async command=>{
    if(document.querySelector('.modular-character[open],.artistry-workshop')||$('lom-browser')?.hasAttribute('open')||motionWorkshop?.isOpen()||effectsWorkshop?.isOpen())return;
    if(humanWorkshop?.isOpen()){
      if(command==='undo'||command==='redo')$('human-workshop').querySelector('[data-human="'+command+'"]')?.click();
      else status('Apply or cancel the open character composition first.');
      return;
    }
    if(command==='undo'||command==='redo'){
      if(resetPreview&&!textEditing(document.activeElement)){status('Apply or discard the preview first.',true);return;}
      if(textEditing(document.activeElement))document.execCommand(command);
      else editHistory(command);
      return;
    }
    if(exporting||sequenceLoading||directorBusy||preparingPortrait||(!$('mesh-workspace').hidden&&command!=='save'))return;
    if(resetActive&&creative.hasPreview()&&command!=='creator'){status('Apply or discard the preview first.',true);return;}
    try{await nativeCommands.get(command)?.();}catch(error){report(error);}
  };
  if(caps.grannyReview){
    const {reviewGranny}=await import('./granny-review.mjs');
    await reviewGranny(localBrowser,api);
  }
}
startStudio().catch(error=>{
  document.getElementById('status').textContent='Studio could not start: '+error.message;
});
