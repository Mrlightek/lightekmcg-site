"""Presets shared by the queue, Blender scene and physics cache."""
from dataclasses import dataclass


@dataclass(frozen=True)
class RenderQuality:
    scale: float
    eevee_samples: int
    cycles_samples: int
    physics_substeps: int
    particle_divisor: int
    full_effects: bool


QUALITIES = {
    "draft": RenderQuality(.5, 4, 1, 2, 3, False),
    "final": RenderQuality(1, 32, 4, 4, 1, True),
}


def quality_for(job):
    return QUALITIES[job.get("quality", "final")]


def output_size(job):
    scale = quality_for(job).scale
    return tuple(max(2, 2 * round(job[key] * scale / 2)) for key in ("width", "height"))
