import * as THREE from "three";

/** A fixed seed gives the grass the same texture in every replay. */
export function grassTexture() {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 512;
	const ctx = canvas.getContext("2d")!;
	let seed = 1729;
	const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
	const image = ctx.createImageData(512, 512);
	for (let i = 0; i < image.data.length; i += 4) {
		const n = random() * 28;
		image.data[i] = 36 + n * 0.7;
		image.data[i + 1] = 104 + n;
		image.data[i + 2] = 56 + n * 0.35;
		image.data[i + 3] = 255;
	}
	ctx.putImageData(image, 0, 0);
	for (let i = 0; i < 17000; i++) {
		ctx.strokeStyle = random() > 0.5 ? "rgba(143,158,78,.15)" : "rgba(28,53,22,.2)";
		const x = random() * 512,
			y = random() * 512;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + random() * 2 - 1, y + 2 + random() * 5);
		ctx.stroke();
	}
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
	texture.repeat.set(18, 8);
	texture.anisotropy = 8;
	return texture;
}
export function createStadium() {
	const group = new THREE.Group();
	function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number) {
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(w, h, d),
			new THREE.MeshStandardMaterial({ color, roughness: 0.9 }),
		);
		mesh.position.set(x, y, z);
		mesh.receiveShadow = true;
		group.add(mesh);
		return mesh;
	}
	box(220, 0.6, 180, 50, -0.5, 0, 0x52643d);
	// Chalk runoff, rubber track, padded perimeter and stepped concrete terraces.
	for (const side of [-1, 1]) {
		box(123, 0.05, 2.3, 50, -0.02, side * 27.7, 0xd8d4bc);
		box(146, 0.12, 5.5, 50, -0.04, side * 35, 0x6b736d);
		box(146, 1.5, 0.6, 50, 0.7, side * 38, 0x153c40);
		for (let row = 0; row < 13; row++) {
			box(
				151,
				0.9,
				1.7,
				50,
				0.4 + row * 0.85,
				side * (40 + row * 1.6),
				row % 3 ? 0x5c686b : 0x9ca49d,
			);
		}
		// Benches, equipment coolers and sideline chain crew markers.
		for (const x of [22, 37, 63, 78]) {
			box(8, 0.15, 1.1, x, 0.8, side * 31, 0xc3cac7);
			for (const dx of [-3, 3]) {
				box(0.15, 0.7, 0.7, x + dx, 0.4, side * 31, 0x575f60);
			}
			box(0.8, 0.8, 0.8, x + 5, 0.4, side * 31, 0xe96c20);
		}
		for (const x of [40, 50]) {
			box(0.12, 3, 0.12, x, 1.5, side * 29, 0xf38121);
			const disk = new THREE.Mesh(
				new THREE.RingGeometry(0.35, 0.58, 12),
				new THREE.MeshBasicMaterial({ color: 0xff6d19, side: THREE.DoubleSide }),
			);
			disk.position.set(x, 3, side * 29);
			group.add(disk);
		}
	}
	for (const end of [-1, 1]) {
		const x = end < 0 ? -10 : 110;
		for (const z of [-26.2, 26.2]) {
			box(0.22, 0.55, 0.22, x, 0.28, z, 0xfa6e19);
		}
		const yellow = new THREE.MeshStandardMaterial({
			color: 0xffcb32,
			metalness: 0.15,
			roughness: 0.4,
		});
		function pole(a: THREE.Vector3, b: THREE.Vector3, r = 0.1) {
			const delta = b.clone().sub(a);
			const mesh = new THREE.Mesh(
				new THREE.CylinderGeometry(r, r, delta.length(), 8),
				yellow,
			);
			mesh.position.copy(a).add(b).multiplyScalar(0.5);
			mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
			mesh.castShadow = true;
			group.add(mesh);
		}
		const rear = x + end * 2;
		pole(new THREE.Vector3(rear, 0, 0), new THREE.Vector3(rear, 3, 0), 0.16);
		pole(new THREE.Vector3(rear, 3, 0), new THREE.Vector3(x, 3.4, 0));
		pole(new THREE.Vector3(x, 3.4, -3.1), new THREE.Vector3(x, 3.4, 3.1));
		for (const z of [-3.1, 3.1]) {
			pole(new THREE.Vector3(x, 3.4, z), new THREE.Vector3(x, 10, z));
		}
		box(0.6, 1.9, 0.6, rear, 0.95, 0, 0x173f47);
	}
	const count = 13 * 116 * 2;
	const crowd = new THREE.InstancedMesh(
		new THREE.IcosahedronGeometry(0.31, 0),
		new THREE.MeshLambertMaterial(),
		count,
	);
	const dummy = new THREE.Object3D();
	const color = new THREE.Color();
	const palette = [
		0x1d353e, 0x2389a0, 0xced9cf, 0xdcc79f, 0x172126, 0x737f86, 0xededdd, 0xbc6d37,
	];
	let n = 0;
	for (const side of [-1, 1]) {
		for (let row = 0; row < 13; row++) {
			for (let seat = 0; seat < 116; seat++) {
				const hash = (seat * 73 + row * 131 + side * 17 + 1000) % 97;
				dummy.position.set(
					-22 + seat * 1.25 + (row % 2) * 0.4,
					1.1 + row * 0.85,
					side * (40 + row * 1.6),
				);
				dummy.scale.set(1, 1.7 + (hash % 4) * 0.12, 0.85);
				dummy.updateMatrix();
				crowd.setMatrixAt(n, dummy.matrix);
				crowd.setColorAt(n++, color.setHex(palette[hash % palette.length]));
			}
		}
	}
	group.add(crowd);
	for (const x of [-15, 115]) {
		for (const z of [-52, 52]) {
			box(0.45, 25, 0.45, x, 12.5, z, 0x879492);
			const lights = box(7, 2.5, 0.5, x, 25, z, 0x414d53);
			lights.lookAt(50, 10, 0);
			const bulbs = new THREE.Mesh(
				new THREE.PlaneGeometry(6.4, 1.8),
				new THREE.MeshBasicMaterial({ color: 0xfff5d7 }),
			);
			bulbs.position.set(0, 0, 0.3);
			lights.add(bulbs);
		}
	}
	return group;
}

// Launch paper strips from the same stepped rows as the spectators.
export function createConfetti(scene: THREE.Scene, homeColor: string) {
	const paper = new THREE.InstancedMesh(
		new THREE.PlaneGeometry(0.32, 0.15),
		new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
		1800,
	);
	paper.frustumCulled = false;
	scene.add(paper);
	const colors = [homeColor, "#ffffff", "#ffc637"].map((hex) => new THREE.Color(hex));
	const strips = Array.from({ length: paper.count }, (_, i) => {
		paper.setColorAt(i, colors[i % 3]);
		const row = Math.floor(Math.random() * 12);
		return {
			x: Math.random() * 142 - 21,
			y: 2 + row * 0.85,
			z: (i % 2 ? 1 : -1) * (40 + row * 1.6),
			delay: Math.random() * 0.36,
			speed: 6 + Math.random() * 5,
			spin: Math.random() * 12 + 6,
		};
	});
	const dummy = new THREE.Object3D();
	return (seconds: number) => {
		paper.visible = seconds > 0 && seconds < 2.7;
		if (!paper.visible) {
			return;
		}
		strips.forEach(({ x, y, z, delay, speed, spin }, i) => {
			const t = seconds - delay;
			const height = t * (speed - 4.9 * t);
			dummy.scale.setScalar(height > 0 ? 1 : 0);
			dummy.position.set(
				x + 1.5 * t + Math.sin(t * spin * 0.4),
				y + height,
				z + Math.sin(t * spin * 0.25),
			);
			dummy.rotation.set(t * spin, i + t * 4, t * 6);
			dummy.updateMatrix();
			paper.setMatrixAt(i, dummy.matrix);
		});
		paper.instanceMatrix.needsUpdate = true;
	};
}
