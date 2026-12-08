export type PropertyMap = Readonly<Record<string, number>>;
export type FilterStateMap = Readonly<Record<string, PropertyMap>>;
export type FilterOperation = 'gaussian_blur' | 'opacity' | 'brightness_contrast' |
  'glow' | 'color_tone' | 'mask_feather' | 'grain';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';
export type Quality = 'draft' | 'final';

export interface FilterProperty {
  type: 'number' | 'integer';
  min: number;
  max: number;
  default: number;
}

export type FilterRegistry = Readonly<Record<FilterOperation, Readonly<Record<string, FilterProperty>>>>;

export type RasterAsset = {id: string; path: string} & (
  {role: 'layer'; color_space: 'srgb' | 'linear'} |
  {role: 'alpha_mask' | 'matte'; color_space: 'non_color'}
);

export interface RasterLayer {
  id: string;
  raster_id: string;
  role: 'clothing' | 'character' | 'scene' | 'prop';
  z_order: number;
  opacity: number;
  blend_mode?: BlendMode;
  mask_id?: string;
  mask_channel?: 'luma' | 'alpha';
  /** Final-canvas pixel coordinates before Draft scaling. Mask shares the layer rectangle. */
  placement?: {x: number; y: number; width: number; height: number};
}

export interface RasterFilter {
  id: string;
  layer_id: string;
  operation: FilterOperation;
  parameters: readonly (FilterProperty & {name: string})[];
}

export type Easing = 'hold' | 'linear' | 'ease_in' | 'ease_out' | 'ease_in_out' |
  {x1: number; y1: number; x2: number; y2: number};

export interface RasterShot {
  frame_count: number;
  continuity: {state_id: string};
  gimp: {
    assets: readonly RasterAsset[];
    layers: readonly RasterLayer[];
    filters: readonly RasterFilter[];
    fx_bindings?: readonly {cue_id: string; filter_id: string; props: PropertyMap}[];
  };
  js: {
    filter_injections: readonly {
      filter_id: string;
      keyframes: readonly {frame: number; props: PropertyMap; easing: Easing}[];
    }[];
    fx: readonly {id: string; frame: number; frames: number}[];
  };
}

export interface ContinuityFilterState {
  state_id: string;
  filters: FilterStateMap;
}

export interface RasterFrameState {
  frame: number;
  continuity_state_id: string;
  filters: FilterStateMap;
}

export interface RasterEvaluator {
  frame(frame: number, options?: {continuity?: ContinuityFilterState; overrides?: FilterStateMap}): RasterFrameState;
}

export interface RasterPassRequest {
  quality: Quality;
  chunk: string;
  /** Explicit states select the frames to render. Use an empty filters map for defaults. */
  states: readonly RasterFrameState[];
  layer_passes?: readonly string[];
}

export function createRasterEvaluator(shot: RasterShot, registry: FilterRegistry): RasterEvaluator;
