import { createRoot, type Root } from 'react-dom/client'

type RendererRootHotData = {
  epsilonkitRendererRoot?: Root
}

export function getOrCreateRendererRoot(
  container: HTMLElement,
  hotData?: RendererRootHotData
): Root {
  const existingRoot = hotData?.epsilonkitRendererRoot
  if (existingRoot) {
    return existingRoot
  }
  const root = createRoot(container)
  if (hotData) {
    hotData.epsilonkitRendererRoot = root
  }
  return root
}
