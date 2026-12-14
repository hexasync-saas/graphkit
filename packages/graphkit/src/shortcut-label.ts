/** Shared display formatting; keyboard matching remains owned by the keymap. */
export function formatWorkflowShortcut(key: string, labels: Partial<Record<'shift' | 'ctrl' | 'meta' | 'mod' | 'alt' | 'escape' | 'space' | 'enter' | 'backspace', string>> = {}): string {
  const parts = key.endsWith('+') ? [...key.slice(0, -1).split('+').filter(Boolean), '+'] : key.split('+');
  const words: Record<string, string> = { arrowup:'↑', arrowdown:'↓', arrowleft:'←', arrowright:'→', shift:'Shift', ctrl:'Ctrl', meta:'Meta', mod:'Ctrl/⌘', alt:'Alt', escape:'Esc', space:'Space', enter:'Enter', backspace:'Backspace', ...labels };
  return parts.map(part => words[part.toLowerCase()] ?? part).join(' + ');
}
