import { useRef, useState } from 'react'

/** Files dragged from Windows onto a part of a page. `over` is true while they hover there. */
export function useFileDrop(enabled: boolean, onFiles: (paths: string[]) => void | Promise<void>) {
  const [over, setOver] = useState(false)
  const depth = useRef(0) // moving over the page's elements sends an enter and a leave for each of them
  const files = (e: React.DragEvent): boolean => e.dataTransfer.types.includes('Files')
  const on = {
    onDragEnter: (e: React.DragEvent) => {
      if (files(e) && enabled) (depth.current++, setOver(true))
    },
    onDragLeave: (e: React.DragEvent) => {
      if (files(e) && enabled && --depth.current <= 0) ((depth.current = 0), setOver(false))
    },
    onDragOver: (e: React.DragEvent) => {
      if (files(e)) (e.preventDefault(), (e.dataTransfer.dropEffect = 'copy'))
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      depth.current = 0
      setOver(false)
      if (!enabled) return
      const paths = [...e.dataTransfer.files].map((f) => window.vanta.pathForFile(f)).filter(Boolean)
      if (paths.length) void onFiles(paths)
    }
  }
  return { over, on }
}
