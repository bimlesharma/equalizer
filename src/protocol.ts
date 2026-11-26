import type { Profile } from "./engine/profile"

export type PublicState = {
  capturingTabId: number | null
  profile: Profile
  error: string | null
}

export type WorkerRequest =
  | { type: "get-state" }
  | { type: "enable" }
  | { type: "disable" }
  | { type: "set-profile"; profile: unknown }

export type WorkerResponse = {
  ok: boolean
  state: PublicState
  activeHere: boolean
  error?: string
}

export type OffscreenRequest =
  | { target: "offscreen"; type: "ping" }
  | { target: "offscreen"; type: "start"; streamId: string; profile: Profile }
  | { target: "offscreen"; type: "stop" }
  | { target: "offscreen"; type: "apply"; profile: Profile }

export type PanelPush = {
  target: "panel"
  type: "state"
  state: PublicState
  activeHere: boolean
}
