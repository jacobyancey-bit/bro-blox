export interface HearthAssetEntry {
  id: string;
  name: string;
  category: "drinkware" | "tableware" | "flatware" | "serveware";
  modelUrl: string;
}

export const PHASE14_HEARTH_ASSETS: readonly HearthAssetEntry[] = [
  { id: "hearth_mug", name: "Hearth Mug", category: "drinkware", modelUrl: "/models/hearth/hearth_mug.glb" },
  { id: "hearth_saucer", name: "Hearth Saucer", category: "tableware", modelUrl: "/models/hearth/hearth_saucer.glb" },
  { id: "hearth_bowl", name: "Hearth Bowl", category: "tableware", modelUrl: "/models/hearth/hearth_bowl.glb" },
  { id: "hearth_spoon", name: "Hearth Spoon", category: "flatware", modelUrl: "/models/hearth/hearth_spoon.glb" },
  { id: "hearth_plate", name: "Hearth Plate", category: "tableware", modelUrl: "/models/hearth/hearth_plate.glb" },
  { id: "hearth_pitcher", name: "Hearth Pitcher", category: "serveware", modelUrl: "/models/hearth/hearth_pitcher.glb" },
];
