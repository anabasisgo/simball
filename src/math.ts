export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
	t = clamp(t, 0, 1);
	return t * t * (3 - 2 * t);
};
