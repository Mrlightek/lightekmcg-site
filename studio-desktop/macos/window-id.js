ObjC.import('CoreGraphics');
function run(argv){
  const windows=ObjC.deepUnwrap($.CGWindowListCopyWindowInfo(1,0));
  const candidates=windows.filter(w=>w.kCGWindowOwnerPID===Number(argv[0])&&w.kCGWindowLayer===0);
  const area=w=>w.kCGWindowBounds.Width*w.kCGWindowBounds.Height;
  candidates.sort((a,b)=>area(b)-area(a));
  if(!candidates.length||area(candidates[0])<250000)throw Error('No visible Studio editor');
  return String(candidates[0].kCGWindowNumber);
}
