"""Build CPU-only OpenSubdiv and ozz into an isolated Studio prefix."""
import hashlib
import os
from pathlib import Path
import subprocess
import tarfile
import shutil
import tempfile

HERE=Path(__file__).resolve().parent
SOURCES=[
 ('PixarAnimationStudios/OpenSubdiv','v3_6_0','bebfd61ab6657a4f4ff27845fb66a167d00395783bfbd253254d87447ed1d879',
  ['-DNO_'+s+'=ON' for s in 'EXAMPLES TUTORIALS REGRESSION PTEX DOC OMP TBB CUDA OPENCL CLEW OPENGL METAL DX TESTS GLTESTS GLEW GLFW MACOS_FRAMEWORK'.split()]),
 ('guillaumeblanc/ozz-animation','0.16.0','a7a34322344e9d839eaf637bbc463404c6aed3f52583dea95c856fea580c2693',
  ['-Dozz_build_'+s+'=OFF' for s in 'tools fbx gltf data samples howtos tests postfix'.split()])]

def download(url,path,expected):
    path.parent.mkdir(parents=True,exist_ok=True)
    def valid(p):
        digest=hashlib.sha256()
        with p.open('rb') as f:
            for chunk in iter(lambda:f.read(1048576),b''):digest.update(chunk)
        return digest.hexdigest()==expected
    if path.is_file() and valid(path):return path
    pending=path.with_suffix('.pending')
    subprocess.run(['curl','--fail','--silent','--show-error','--location','--proto','=https','--retry','2',
                    '--max-time','1500',url,'-o',str(pending)],check=True)
    if not valid(pending):
        pending.unlink()
        raise ValueError('Wrong SHA256 for '+path.name)
    pending.replace(path)
    return path

def build(prefix,cache):
    def compile_one(source,build_dir,options):
        subprocess.run(['cmake','-S',str(source),'-B',str(build_dir),'-DCMAKE_BUILD_TYPE=Release',
                        '-DBUILD_SHARED_LIBS=OFF','-DCMAKE_INSTALL_PREFIX='+str(prefix),
                        '-DCMAKE_PREFIX_PATH='+str(prefix),*options],check=True)
        subprocess.run(['cmake','--build',str(build_dir),'--parallel',os.getenv('LIGHTEK_BUILD_JOBS','2')],check=True)
        subprocess.run(['cmake','--install',str(build_dir)],check=True)
    # CMake caches absolute paths. Stage sources at a stable path outside the temporary app.
    fingerprint = hashlib.sha256(Path(__file__).read_bytes())
    for file in ("CMakeLists.txt", "film_geometry.cpp"):
        fingerprint.update((HERE/"cpp"/file).read_bytes())
    temp = prefix.parent/"geometry-build"/fingerprint.hexdigest()[:16]
    temp.mkdir(parents=True,exist_ok=True)
    for repo,tag,sha,opts in SOURCES:
        archive=download('https://codeload.github.com/'+repo+'/tar.gz/refs/tags/'+tag,cache/(tag+'.tgz'),sha)
        dest=temp/tag
        if not dest.exists():
            with tempfile.TemporaryDirectory(dir=temp) as folder:
                with tarfile.open(archive) as t:
                    t.extractall(Path(folder)/"src",filter="data")
                (Path(folder)/"src").rename(dest)
        compile_one(next(dest.iterdir()),temp/('build-'+tag),opts)
    source = temp/"cpp"
    source.mkdir(exist_ok=True)
    for file in ("CMakeLists.txt", "film_geometry.cpp"):
        target = source/file
        if not target.exists() or target.read_bytes() != (HERE/"cpp"/file).read_bytes():
            shutil.copyfile(HERE/"cpp"/file,target)
    compile_one(source,temp/'helper',[])
