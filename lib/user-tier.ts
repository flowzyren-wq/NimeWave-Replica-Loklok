export type LevelTier = {
  id: number;
  name: string;
  minLevel: number;
  maxLevel: number;
  rangeLabel: string;
  color: string;
  imageUrl: string;
};

export const LEVEL_TIERS: readonly LevelTier[] = [
  {
    id: 1,
    name: "Stone",
    minLevel: 0,
    maxLevel: 1,
    rangeLabel: "Level 1",
    color: "#94A3B8",
    imageUrl: "https://i.ibb.co.com/jvMvJ5qn/1.png",
  },
  {
    id: 2,
    name: "Bronze",
    minLevel: 2,
    maxLevel: 4,
    rangeLabel: "Level 2 - 4",
    color: "#D97706",
    imageUrl: "https://i.ibb.co.com/vxjGKNQB/2.png",
  },
  {
    id: 3,
    name: "Silver",
    minLevel: 5,
    maxLevel: 9,
    rangeLabel: "Level 5 - 9",
    color: "#CBD5E1",
    imageUrl: "https://i.ibb.co.com/C5bsnJ50/3.png",
  },
  {
    id: 4,
    name: "Gold",
    minLevel: 10,
    maxLevel: 19,
    rangeLabel: "Level 10 - 19",
    color: "#FBBF24",
    imageUrl: "https://i.ibb.co.com/39LhRyPW/4.png",
  },
  {
    id: 5,
    name: "Emerald",
    minLevel: 20,
    maxLevel: 34,
    rangeLabel: "Level 20 - 34",
    color: "#34D399",
    imageUrl: "https://i.ibb.co.com/chpNM56V/5.png",
  },
  {
    id: 6,
    name: "Sapphire",
    minLevel: 35,
    maxLevel: 49,
    rangeLabel: "Level 35 - 49",
    color: "#38BDF8",
    imageUrl: "https://i.ibb.co.com/VWY9GPKh/6.png",
  },
  {
    id: 7,
    name: "Amethyst",
    minLevel: 50,
    maxLevel: 74,
    rangeLabel: "Level 50 - 74",
    color: "#C084FC",
    imageUrl: "https://i.ibb.co.com/bM2Mvdbg/7.png",
  },
  {
    id: 8,
    name: "Ruby Star",
    minLevel: 75,
    maxLevel: 99,
    rangeLabel: "Level 75 - 99",
    color: "#F61E4D",
    imageUrl: "https://i.ibb.co.com/Ndtxp5Cj/8.png",
  },
  {
    id: 9,
    name: "Celestial",
    minLevel: 100,
    maxLevel: 149,
    rangeLabel: "Level 100 - 149",
    color: "#FB923C",
    imageUrl: "https://i.ibb.co.com/W8Nx0bR/9.png",
  },
  {
    id: 10,
    name: "Eternal",
    minLevel: 150,
    maxLevel: Infinity,
    rangeLabel: "Level 150+",
    color: "#F8FAFC",
    imageUrl: "https://i.ibb.co.com/sdyN9q4j/10.png",
  },
];

export function getTierForLevel(level: number) {
  const currentTier =
    LEVEL_TIERS.find(
      (t) => level >= t.minLevel && (level <= t.maxLevel || t.maxLevel === Infinity)
    ) || LEVEL_TIERS[0];

  const currentTierIndex = LEVEL_TIERS.findIndex((t) => t.id === currentTier.id);
  const nextTier = LEVEL_TIERS[currentTierIndex + 1] || null;

  let progressPercent = 0;
  let levelsRemaining = 0;

  if (nextTier) {
    const range = nextTier.minLevel - currentTier.minLevel;
    const progress = Math.max(0, level - currentTier.minLevel);
    progressPercent =
      range > 0
        ? Math.min(100, Math.max(0, Math.floor((progress / range) * 100)))
        : 100;
    levelsRemaining = Math.max(0, nextTier.minLevel - level);
  } else {
    progressPercent = 100;
    levelsRemaining = 0;
  }

  return {
    currentTier,
    nextTier,
    progressPercent,
    levelsRemaining,
  };
}
