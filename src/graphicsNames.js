// Nomes das opções gráficas do jogo. O que não estiver aqui (opções novas de
// um patch) aparece com o nome interno separado em palavras.
const NAMES = {
  QuickPresets: ['Predefinição do jogo', 'Game preset'],
  TextureQuality: ['Qualidade das texturas', 'Texture quality'],
  FieldOfView: ['Campo de visão', 'Field of view'],
  FilmGrain: ['Granulação de filme', 'Film grain'],
  ChromaticAberration: ['Aberração cromática', 'Chromatic aberration'],
  DepthOfField: ['Profundidade de campo', 'Depth of field'],
  LensFlares: ['Reflexos de lente', 'Lens flare'],
  MotionBlur: ['Desfoque de movimento', 'Motion blur'],
  ContactShadows: ['Sombras de contato', 'Contact shadows'],
  FacialTangentUpdates: ['Iluminação facial aprimorada', 'Improved facial lighting'],
  AntiAliasing: ['Antisserrilhamento', 'Anti-aliasing'],
  Anisotropy: ['Filtro anisotrópico', 'Anisotropy'],
  ShadowMeshQuality: ['Malha das sombras locais', 'Local shadow mesh quality'],
  LocalShadowsQuality: ['Sombras locais', 'Local shadows'],
  CascadedShadowsRange: ['Alcance das sombras em cascata', 'Cascaded shadows range'],
  CascadedShadowsResolution: ['Resolução das sombras em cascata', 'Cascaded shadows resolution'],
  DistantShadowsResolution: ['Sombras distantes', 'Distant shadows'],
  VolumetricFogResolution: ['Neblina volumétrica', 'Volumetric fog'],
  VolumetricCloudsQuality: ['Nuvens volumétricas', 'Volumetric clouds'],
  MaxDynamicDecals: ['Decalques dinâmicos', 'Max dynamic decals'],
  ScreenSpaceReflectionsQuality: ['Reflexos em espaço de tela', 'Screen space reflections'],
  SubsurfaceScatteringQuality: ['Dispersão na pele', 'Subsurface scattering'],
  AmbientOcclusion: ['Oclusão de ambiente', 'Ambient occlusion'],
  ColorPrecision: ['Precisão de cor', 'Color precision'],
  GlobaIlluminationRange: ['Alcance da iluminação global', 'Global illumination range'],
  GlobalIlluminationRange: ['Alcance da iluminação global', 'Global illumination range'],
  MirrorQuality: ['Qualidade dos espelhos', 'Mirror quality'],
  LODPreset: ['Nível de detalhe (LOD)', 'Level of detail (LOD)'],
  CrowdDensity: ['Densidade da multidão', 'Crowd density'],
  DynamicResolutionScaling: ['Resolução dinâmica', 'Dynamic resolution'],
  DRS_TargetFPS: ['Resolução dinâmica: FPS alvo', 'Dynamic resolution: target FPS'],
  DRS_MinimalResolution: ['Resolução dinâmica: mínimo (%)', 'Dynamic resolution: minimum (%)'],
  DRS_MaximalResolution: ['Resolução dinâmica: máximo (%)', 'Dynamic resolution: maximum (%)'],
  StaticResolutionScaling: ['Escala de resolução fixa', 'Static resolution scaling'],
  SRS_Resolution: ['Escala fixa: resolução (%)', 'Static scaling: resolution (%)'],
  ResolutionScaling: ['Escala de resolução', 'Resolution scaling'],
  DLSS: ['DLSS', 'DLSS'],
  DLSS_BackendPreset: ['Modelo do DLSS', 'DLSS model'],
  DLSS_Preset: ['Modelo do DLSS', 'DLSS model'],
  DLSS_NewSharpness: ['Nitidez do DLSS', 'DLSS sharpness'],
  DLSS_Sharpness: ['Nitidez do DLSS', 'DLSS sharpness'],
  DLSS_D: ['Reconstrução de raios (DLSS)', 'DLSS ray reconstruction'],
  DLSSFrameGen: ['Geração de quadros (DLSS)', 'DLSS frame generation'],
  DLSS_FrameGeneration: ['Geração de quadros (DLSS)', 'DLSS frame generation'],
  FrameGeneration: ['Geração de quadros', 'Frame generation'],
  RayTracing: ['Ray tracing', 'Ray tracing'],
  RayTracedReflections: ['Reflexos com RT', 'Ray-traced reflections'],
  RayTracedSunShadows: ['Sombras do sol com RT', 'Ray-traced sun shadows'],
  RayTracedLocalShadows: ['Sombras locais com RT', 'Ray-traced local shadows'],
  RayTracedLighting: ['Iluminação com RT', 'Ray-traced lighting'],
  RayTracedPathTracing: ['Path tracing', 'Path tracing'],
  OutputMonitor: ['Monitor', 'Monitor'],
  VSync: ['VSync', 'VSync'],
  MaximumFPS_OnOff: ['Limitar FPS', 'Limit FPS'],
  MaximumFPS_Value: ['Limite de FPS', 'FPS limit'],
  WindowMode: ['Modo de janela', 'Window mode'],
  Resolution: ['Resolução', 'Resolution'],
  HDRModes: ['HDR', 'HDR'],
  TonemappingMidpoint: ['HDR: ponto médio', 'HDR: tone-mapping midpoint'],
  MaxMonitorBrightness: ['HDR: brilho máximo', 'HDR: maximum brightness'],
  PaperWhiteLevel: ['HDR: nível de branco', 'HDR: paper white'],
  Gamma: ['Gama', 'Gamma'],
};
const VALUES = {
  Off: 'Desligado', On: 'Ligado', Low: 'Baixo', Medium: 'Médio', High: 'Alto', Auto: 'Automático', Quality: 'Qualidade', Balanced: 'Equilibrado',
  Performance: 'Desempenho', 'Ultra Performance': 'Ultra desempenho', Custom: 'Personalizado', None: 'Nenhum', Insane: 'Insano', Psycho: 'Psycho',
  BorderlessWindowed: 'Janela sem bordas', Windowed: 'Janela', Fullscreen: 'Tela cheia',
};
const GROUPS = {
  '/graphics': ['Geral', 'General'],
  '/graphics/basic': ['Efeitos', 'Effects'],
  '/graphics/advanced': ['Avançado', 'Advanced'],
  '/graphics/dynamicresolution': ['Resolução e upscaling', 'Resolution and upscaling'],
  '/graphics/raytracing': ['Ray tracing', 'Ray tracing'],
  '/gameplay/performance': ['Multidão', 'Crowd'],
  '/video/display': ['Tela', 'Display'],
};
const words = (s) => String(s).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
const pick = (pair, en) => pair?.[en ? 1 : 0];

export const optionName = (name, en) => pick(NAMES[name], en) || words(name);
export const groupName = (g, en) => pick(GROUPS[g], en) || words(g.split('/').pop());
export function valueName(v, en) {
  if (typeof v !== 'string') return String(v);
  const short = (v.startsWith('UI-') ? v.split('-').pop() : v).replace(/^DLSS_BackendPreset_/, '').replace(/^Transformer2$/, 'Transformer 2');
  return (!en && VALUES[short]) || words(short);
}
