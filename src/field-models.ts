import * as THREE from "three";

import { grassTexture } from "./stadium";
import type { Team } from "./types";

export function createFieldMarkings(away: Team, home: Team) {
	const fieldGroup = new THREE.Group();
	function rect(
		x: number,
		z: number,
		w: number,
		d: number,
		color: THREE.ColorRepresentation,
		y = 0.03,
		opacity = 1,
	) {
		const m = new THREE.Mesh(
			new THREE.PlaneGeometry(w, d),
			new THREE.MeshStandardMaterial({
				color,
				transparent: opacity < 1,
				opacity,
				side: THREE.DoubleSide,
				depthWrite: opacity === 1,
			}),
		);
		m.rotation.x = -Math.PI / 2;
		m.position.set(x, y, z);
		fieldGroup.add(m);
		return m;
	}
	function textPlane(
		text: string,
		x: number,
		z: number,
		rotation = 0,
		size = 3.7,
		color = "#ffffff",
	) {
		const canvas = document.createElement("canvas");
		canvas.width = 256;
		canvas.height = 128;
		const ctx = canvas.getContext("2d");
		if (!ctx) {
			throw new Error("Could not create field label textures.");
		}
		ctx.fillStyle = color;
		ctx.font = "900 95px Arial Narrow, sans-serif";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(text, 128, 64);
		const texture = new THREE.CanvasTexture(canvas);
		const mesh = new THREE.Mesh(
			new THREE.PlaneGeometry(size * 2, size),
			new THREE.MeshStandardMaterial({
				map: texture,
				transparent: true,
				side: THREE.DoubleSide,
				depthWrite: false,
			}),
		);
		mesh.rotation.x = -Math.PI / 2;
		mesh.rotation.z = rotation;
		mesh.position.set(x, 0.09, z);
		fieldGroup.add(mesh);
	}
	const turf = rect(50, 0, 120, 53.3, 0xffffff, 0);
	turf.material = new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 });
	turf.receiveShadow = true;
	for (let x = 0; x < 100; x += 10) {
		rect(x + 5, 0, 10, 53.3, (x / 10) % 2 ? 0xa9bd84 : 0x183c18, 0.01, 0.075);
	}
	rect(-5, 0, 10, 53.3, "#" + away.color, 0.015, 0.88);
	rect(105, 0, 10, 53.3, "#" + home.color, 0.015, 0.88);
	for (let x = 0; x <= 100; x += 5) {
		rect(x, 0, 0.13, 53.3, 0xe2eade, 0.04, 0.85);
		if (x > 0 && x < 100 && x % 10 === 0) {
			for (const z of [-17, 17]) {
				textPlane(String(x <= 50 ? x : 100 - x), x, z, z < 0 ? 0 : Math.PI);
			}
		}
	}
	for (let x = 1; x < 100; x++) {
		if (x % 5 === 0) {
			continue;
		}
		for (const z of [-3.08, 3.08, -25.9, 25.9]) {
			rect(x, z, 0.09, 1.1, 0xf1f3e8, 0.05, 0.75);
		}
	}
	rect(50, -26.65, 120, 0.22, 0xffffff, 0.05);
	rect(50, 26.65, 120, 0.22, 0xffffff, 0.05);
	textPlane(away.abbreviation, -5, 0, Math.PI / 2, 7, "#e7f1e4");
	textPlane(home.abbreviation, 105, 0, -Math.PI / 2, 7, "#e7f1e4");
	for (const x of [-10, 110]) {
		rect(x, 0, 0.22, 53.3, 0xffffff, 0.05);
	}
	textPlane(home.abbreviation, 50, 0, Math.PI / 2, 6, "#d2dacc");
	// Subtle wear through the hashes, concentrated near midfield.
	for (let i = 0; i < 180; i++) {
		const x = 12 + ((i * 17.31) % 76),
			z = ((i * 7.19) % 16) - 8;
		rect(x, z, 0.3 + (i % 4) * 0.12, 0.07, 0xaba576, 0.025, 0.12);
	}
	const lineOfScrimmage = rect(50, 0, 0.24, 53, 0x68bdff, 0.08, 0.8);
	const gainLine = rect(60, 0, 0.24, 53, 0xf5dc4f, 0.08, 0.75);

	return { group: fieldGroup, lineOfScrimmage, gainLine };
}
