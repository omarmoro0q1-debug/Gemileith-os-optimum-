export type AppCategory = 'Social' | 'Communication' | 'Media' | 'System' | 'Gaming' | 'Productivity' | 'Utilities' | 'Reading';
export type VisualMaterial = 'MatteMetal' | 'PolishedGlass' | 'OrganicLiquid' | 'CosmicPlasma' | 'AncientStone' | 'TextileFabric';
export type WearType = 'scratches' | 'cracks' | 'oxidation' | 'tears' | 'glow-lines';

export interface AppProfile {
  id: string;
  name: string;
  category: AppCategory;
  baseColor: string;
  secondaryColor: string;
  material: VisualMaterial;
  wearAndTear: WearType[];
  iconName: string; // The core concept/essence represented by a Lucide icon
  breathingSpeed: number; // Duration of one breath cycle in seconds
  description: string;
  isPaused?: boolean;
  versionId?: string;
  usageFrequency?: number;
  tier?: 'Essential' | 'Secondary' | 'Archived';
}
