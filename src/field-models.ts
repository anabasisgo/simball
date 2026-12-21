import * as THREE from "three";

import type { Team } from "./types";

export type Player = THREE.Group & { legs: THREE.Mesh[] };

export function createPlayer(color: THREE.ColorRepresentation): Player {
	const group = new THREE.Group() as Player;
	const jersey = new THREE.MeshStandardMaterial({ color });
	const pants = new THREE.MeshStandardMaterial({ color: 0xdce3dd });
	const helmet = new THREE.MeshStandardMaterial({
		color: 0xe7ece8,
		metalness: 0.2,
		roughness: 0.45,
	});
	const dark = new THREE.MeshStandardMaterial({ color: 0x27302b });
	function part(
		geometry: THREE.BufferGeometry,
		material: THREE.Material,
		x: number,
		y: number,
		z: number,
	) {
		const mesh = new THREE.Mesh(geometry, material);
		mesh.position.set(x, y, z);
		group.add(mesh);
		return mesh;
	}
	part(new THREE.CapsuleGeometry(0.48, 0.8, 4, 8), jersey, 0, 1.52, 0);
	part(new THREE.SphereGeometry(0.42, 10, 8), helmet, 0, 2.42, 0);
	part(new THREE.BoxGeometry(0.8, 0.12, 0.12), dark, 0, 2.36, 0.39);
	const legs = [];
	for (const x of [-0.23, 0.23]) {
		legs.push(part(new THREE.CapsuleGeometry(0.15, 0.65, 3, 6), pants, x, 0.5, 0));
		part(new THREE.CapsuleGeometry(0.14, 0.7, 3, 6), jersey, x * 3, 1.45, 0);
	}
	group.legs = legs;
	return group;
}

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
			new THREE.MeshBasicMaterial({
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
		if (!ctx) throw new Error("Could not create field label textures.");
		ctx.fillStyle = color;
		ctx.font = "bold 95px system-ui";
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(text, 128, 64);
		const texture = new THREE.CanvasTexture(canvas);
		const mesh = new THREE.Mesh(
			new THREE.PlaneGeometry(size * 2, size),
			new THREE.MeshBasicMaterial({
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
	rect(50, 0, 120, 53.3, 0x326d42, 0);
	for (let x = 0; x < 100; x += 10)
		rect(x + 5, 0, 10, 53.3, (x / 10) % 2 ? 0x397a48 : 0x347246, 0.01);
	rect(-5, 0, 10, 53.3, 0x285c39, 0.01);
	rect(105, 0, 10, 53.3, 0x285c39, 0.01);
	for (let x = 0; x <= 100; x += 5) {
		rect(x, 0, 0.13, 53.3, 0xe2eade, 0.04, 0.85);
		if (x > 0 && x < 100) {
			for (const z of [-17, 17])
				textPlane(String(x <= 50 ? x : 100 - x), x, z, z < 0 ? 0 : Math.PI);
		}
	}
	for (let x = 1; x < 100; x++) {
		if (x % 5 === 0) continue;
		for (const z of [-9.2, 9.2, -25.9, 25.9]) rect(x, z, 0.09, 1.1, 0xf1f3e8, 0.05, 0.75);
	}
	rect(50, -26.65, 120, 0.22, 0xffffff, 0.05);
	rect(50, 26.65, 120, 0.22, 0xffffff, 0.05);
	textPlane(away.abbreviation, -5, 0, Math.PI / 2, 5, "#e7f1e4");
	textPlane(home.abbreviation, 105, 0, -Math.PI / 2, 5, "#e7f1e4");
	const lineOfScrimmage = rect(50, 0, 0.24, 53, 0x68bdff, 0.08, 0.8);
	const gainLine = rect(60, 0, 0.24, 53, 0xf5dc4f, 0.08, 0.75);

	return { group: fieldGroup, lineOfScrimmage, gainLine };
}
