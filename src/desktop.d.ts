interface Window {
  s2pDesktop?: {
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
