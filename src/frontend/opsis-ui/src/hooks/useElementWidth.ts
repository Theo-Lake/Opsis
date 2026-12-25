import { useLayoutEffect, useRef, useState } from "react";

/** Tracks an element's rendered content width so fixed-height SVG charts can draw in real pixels. */
export function useElementWidth<T extends Element>(fallbackWidth: number, fallbackHeight = 0) {
	const ref = useRef<T>(null);
	const [width, setWidth] = useState(fallbackWidth);
	const [height, setHeight] = useState(fallbackHeight);

	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;

		const update = (nextWidth: number, nextHeight: number) => {
			if (nextWidth > 0) setWidth(Math.round(nextWidth));
			if (nextHeight > 0) setHeight(Math.round(nextHeight));
		};
		const initialRect = element.getBoundingClientRect();
		update(initialRect.width, initialRect.height);

		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (entry) update(entry.contentRect.width, entry.contentRect.height);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	return { ref, width, height };
}
