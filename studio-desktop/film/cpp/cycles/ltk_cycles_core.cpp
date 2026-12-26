// Lightek native Cycles session adapter; links the existing standalone SDK.
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include "device/device.h"
#include "scene/camera.h"
#include "scene/scene.h"
#include "session/buffers.h"
#include "session/session.h"
#include "util/log.h"
#include "util/path.h"
#include "util/unique_ptr.h"
#include "app/cycles_xml.h"
#include "app/oiio_output_driver.h"

using namespace ccl;

int main(int argc, const char **argv)
{
  if (argc == 2 && std::strcmp(argv[1], "--version") == 0) {
    std::puts("Lightek native Cycles session adapter 1");
    return 0;
  }
  if (argc != 7) return 2;
  const int width=std::atoi(argv[3]), height=std::atoi(argv[4]),
            samples=std::atoi(argv[5]), threads=std::atoi(argv[6]);
  if (width<1 || width>4096 || height<1 || height>4096 ||
      samples<1 || samples>4096 || threads<1 || threads>8) return 2;
  util_logging_init(argv[0]);
  path_init();
  SessionParams params;
  const auto devices=Device::available_devices(DEVICE_MASK(DEVICE_CPU));
  if (devices.empty()) return 3;
  params.device=devices.front();
  params.background=true;
  params.samples=samples;
  params.threads=threads;
  params.use_auto_tile=false;
  params.tile_size=0;
  SceneParams scene_params;
  Session session(params,scene_params);
  session.set_output_driver(make_unique<OIIOOutputDriver>(
      argv[2], "combined", [](const string &message){std::fprintf(stderr,"%s\n",message.c_str());}));
  xml_read_file(session.scene,argv[1]);
  session.scene->camera->set_full_width(width);
  session.scene->camera->set_full_height(height);
  session.scene->camera->compute_auto_viewplane();
  Pass *pass=session.scene->create_node<Pass>();
  pass->set_name(ustring("combined"));
  pass->set_type(PASS_COMBINED);
  BufferParams buffers;
  buffers.width=buffers.full_width=width;
  buffers.height=buffers.full_height=height;
  session.reset(params,buffers);
  session.start();
  session.wait();
  return 0;
}
