const state = globalThis as typeof globalThis & {
  viewers?: Map<string, { name: string; title: string; quality: string; device: string; at: number }>;
};
export const viewers = (state.viewers ??= new Map());
export function live() {
  for (const [id, v] of viewers) if (Date.now() - v.at > 30000) viewers.delete(id);
  return [...viewers.values()];
}
