export type Placement = "player" | "sidebar" | "float"

export function resolvePlacement(
  choice: Placement,
  slots: { player: boolean; sidebar: boolean; fullscreen: boolean },
): Placement {
  if (choice === "float") return "float"
  if (choice === "player") return slots.player ? "player" : "float"
  if (slots.fullscreen || !slots.sidebar) return slots.player ? "player" : "float"
  return "sidebar"
}
