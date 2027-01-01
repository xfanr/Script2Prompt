interface Window {
  s2pDesktop?: {
    ready(): void
    windowAction(action:'minimize'|'toggle'|'close'): void
    onMaximized(callback:(value:boolean)=>void): ()=>void
    showMenu(label: string, left: number): void
    canvas(operation: string, data?: unknown): Promise<any>
    dropped(file: File): Promise<import('./canvas').LocalFile | undefined>
    webDav(request: {
      url: string
      method: string
      headers: Record<string, string>
      body?: BodyInit | null
    }): Promise<{ status: number; etag: string | null; text: string }>
  }
}
