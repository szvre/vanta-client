import type { Loader } from '@shared/types'

/** Why Vanta's in-game client can't be in an instance, in the words of the dialogs. */
export function noClient(loader: Loader, mc: string, builds: { mcVersion: string; loader: Loader }[] | undefined): string {
  if (loader !== 'fabric' && builds?.some((b) => b.mcVersion === mc)) return `The Vanta in-game client only works with Fabric. Pick Fabric to get the Vanta menu, HUD and Vanta's own FPS boosts in Minecraft ${mc}.`
  return `The Vanta in-game client won't work with Minecraft ${mc}. It needs Fabric 1.21.6 or newer. You can still play ${mc} from here, just without the Vanta menu, HUD and Vanta's own FPS boosts.`
}
