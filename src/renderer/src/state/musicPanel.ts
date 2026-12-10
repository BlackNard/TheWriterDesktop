import { create } from 'zustand'

interface MusicPanelState {
  open: boolean
  playing: boolean
  toggle(): void
  close(): void
  setPlaying(playing: boolean): void
}

export const useMusicPanel = create<MusicPanelState>()((set) => ({
  open: false,
  playing: false,
  toggle: () => set((state) => ({ open: !state.open })),
  close: () => set({ open: false }),
  setPlaying: (playing) => set({ playing })
}))
