export function scrollHorizontal(event: WheelEvent, track: HTMLElement) {
  if (event.deltaX || event.shiftKey || event.ctrlKey) return
  const before = track.scrollLeft
  track.scrollLeft += event.deltaY
  if (track.scrollLeft !== before) event.preventDefault()
}
