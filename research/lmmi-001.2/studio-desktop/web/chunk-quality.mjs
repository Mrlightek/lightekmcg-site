export const chunkQualities=[
  ['draft','Draft Preview'],['final','Final Render']
];
export const isChunkQuality=value=>chunkQualities.some(([key])=>key===value);
