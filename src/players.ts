import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

export type PlayerPose =
	| "stance"
	| "run"
	| "block"
	| "throw"
	| "catch"
	| "carry"
	| "wrap"
	| "tackle"
	| "recover";
export type Player = THREE.Group & {
	identify: (jersey?: string, name?: string) => void;
	fallAmount: number;
	stanceAmount: number;
	pose: (time: number, distance: number, speed: number, pose: PlayerPose, amount: number) => void;
};

export async function loadPlayers() {
	return new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/models/player.glb`);
}

export function createPlayer(asset: GLTF, color: string, index: number, home: boolean): Player {
	const player = new THREE.Group() as Player;
	const model = clone(asset.scene);
	const bones: Record<string, THREE.Bone> = {};
	const rest: { bone: THREE.Bone; q: THREE.Quaternion; p: THREE.Vector3 }[] = [];
	model.traverse((node) => {
		if (node instanceof THREE.Bone) {
			bones[node.name] = node;
			rest.push({ bone: node, q: node.quaternion.clone(), p: node.position.clone() });
		}
		if (node instanceof THREE.Mesh) {
			node.castShadow = true;
			node.receiveShadow = true;
			const recolor = (original: THREE.Material) => {
				const material = (original as THREE.MeshStandardMaterial).clone();
				material.flatShading = true;
				material.metalness = 0;
				material.roughness = 0.88;
				if (material.name === "Shirt") {
					material.color.set(home ? color : "#f0efdf");
				}
				if (material.name === "Pants") {
					material.color.set(home ? "#d3d9dc" : "#e5e4db");
				}
				if (material.name === "Socks") {
					material.color.set(color);
				}
				if (material.name === "Skin") {
					material.color.set(["#9b623e", "#633d29", "#c18e65", "#493026"][index % 4]);
				}
				if (material.name === "Hair") {
					material.color.set("#292521");
				}
				return material;
			};
			node.material = Array.isArray(node.material)
				? node.material.map(recolor)
				: recolor(node.material);
		}
	});
	model.updateMatrixWorld(true);
	const jersey = new THREE.MeshStandardMaterial({
		color: home ? color : "#f0efdf",
		flatShading: true,
		roughness: 0.9,
	});
	const shell = new THREE.MeshStandardMaterial({
		color: color,
		flatShading: true,
		roughness: 0.45,
		metalness: 0.16,
	});
	const dark = new THREE.MeshStandardMaterial({ color: "#20272b", roughness: 0.65 });
	const white = new THREE.MeshStandardMaterial({ color: "#eeeede", roughness: 0.7 });
	function equipment(
		geometry: THREE.BufferGeometry,
		material: THREE.Material,
		position: number[],
		bone: string,
	) {
		const mesh = new THREE.Mesh(geometry, material);
		mesh.position.fromArray(position);
		mesh.castShadow = true;
		model.add(mesh);
		bones[bone].attach(mesh);
		return mesh;
	}
	// Equipment is built in the source model's units, then attached to the rig.
	const helmet = equipment(new THREE.SphereGeometry(0.59, 10, 7), shell, [0, 4.5, 0.04], "Head");
	helmet.scale.multiply(new THREE.Vector3(0.9, 1, 1.08));
	equipment(new THREE.BoxGeometry(0.76, 0.31, 0.12), dark, [0, 4.36, 0.59], "Head");
	for (const y of [4.12, 4.27]) {
		equipment(new THREE.BoxGeometry(0.78, 0.055, 0.055), dark, [0, y, 0.72], "Head");
	}
	for (const x of [-0.36, 0.36]) {
		equipment(new THREE.BoxGeometry(0.05, 0.42, 0.22), dark, [x, 4.25, 0.65], "Head");
		equipment(new THREE.SphereGeometry(0.13, 8, 6), white, [x * 1.35, 4.25, 0.23], "Head");
	}
	equipment(new THREE.BoxGeometry(0.12, 0.09, 0.98), white, [0, 5.04, 0.02], "Head");
	for (const x of [-0.53, 0.53]) {
		const pad = equipment(
			new THREE.SphereGeometry(0.45, 8, 5),
			jersey,
			[x, 3.78, 0.08],
			"Torso",
		);
		pad.scale.multiply(new THREE.Vector3(1.24, 0.88, 1.14));
	}
	const chest = equipment(new THREE.SphereGeometry(0.7, 8, 6), jersey, [0, 3.48, 0.08], "Torso");
	chest.scale.multiply(new THREE.Vector3(1, 0.85, 0.65));
	for (const side of [-1, 1]) {
		const leg = side > 0 ? "L" : "R";
		const x = side * 0.33;
		const thigh = equipment(
			new THREE.SphereGeometry(0.29, 8, 6),
			white,
			[x, 1.7, 0.13],
			`UpperLeg${leg}`,
		);
		thigh.scale.multiply(new THREE.Vector3(1, 1.65, 1.15));
		equipment(new THREE.SphereGeometry(0.23, 8, 6), white, [x, 1.21, 0.2], `LowerLeg${leg}`);
		equipment(
			new THREE.CylinderGeometry(0.17, 0.14, 0.8, 8),
			home ? jersey : shell,
			[x, 0.65, 0.2],
			`LowerLeg${leg}`,
		);
		equipment(new THREE.BoxGeometry(0.36, 0.2, 0.65), dark, [x, 0.13, 0.27], `LowerLeg${leg}`);
	}
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 128;
	const ctx = canvas.getContext("2d")!;
	ctx.fillStyle = home ? "#ffffff" : color;
	ctx.font = "900 94px Impact, sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	const map = new THREE.CanvasTexture(canvas);
	let current = "";
	player.identify = (jersey, name) => {
		player.name = name ?? "";
		const label = jersey ?? "";
		if (current === label) {
			return;
		}
		current = label;
		ctx.clearRect(0, 0, 128, 128);
		ctx.fillText(label, 64, 70);
		map.needsUpdate = true;
	};
	map.colorSpace = THREE.SRGBColorSpace;
	const number = new THREE.MeshStandardMaterial({
		map,
		transparent: true,
		roughness: 1,
		depthWrite: false,
	});
	for (const side of [-1, 1]) {
		const decal = equipment(
			new THREE.PlaneGeometry(0.92, 0.85),
			number,
			[0, 3.45, side > 0 ? 0.55 : -0.4],
			"Torso",
		);
		if (side < 0) {
			decal.rotateY(Math.PI);
		}
	}
	const mixer = new THREE.AnimationMixer(model);
	const idle = mixer.clipAction(asset.animations.find((a) => a.name.endsWith("_Idle"))!).play();
	const walk = mixer.clipAction(asset.animations.find((a) => a.name.endsWith("_Walk"))!).play();
	const run = mixer.clipAction(asset.animations.find((a) => a.name.endsWith("_Run"))!).play();
	const lineman = index < 5;
	model.scale.set(lineman ? 0.58 : 0.48, index === 6 ? 0.405 : 0.435, lineman ? 0.54 : 0.46);
	for (const x of [-0.54, 0.54]) {
		const band = equipment(
			new THREE.CylinderGeometry(0.395, 0.39, 0.09, 16),
			home ? white : shell,
			[x, 3.68, 0.08],
			"Torso",
		);
		band.scale.z *= 1.18;
	}
	player.add(model);
	player.fallAmount = 0;
	player.stanceAmount = 0;
	const groundBounds = new THREE.Box3();
	player.pose = (time, distance, speed, pose, amount) => {
		for (const { bone, q, p } of rest) {
			bone.quaternion.copy(q);
			bone.position.copy(p);
		}
		const fallen =
			pose === "wrap" || pose === "tackle" || pose === "recover"
				? THREE.MathUtils.clamp(amount, 0, 1)
				: 0;
		const moving = THREE.MathUtils.clamp(speed / 1.5, 0, 1) * (1 - fallen);
		const running = THREE.MathUtils.clamp((speed - 2) / 2, 0, 1);
		idle.setEffectiveWeight(1 - moving);
		walk.setEffectiveWeight(moving * (1 - running));
		run.setEffectiveWeight(moving * running);
		// Hold each stride pose for a few frames while the feet travel downfield.
		const phase = index * 0.13;
		walk.time =
			((Math.floor((distance / 1.1 + phase) * 10) % 10) / 10) * walk.getClip().duration;
		idle.time = (Math.floor(time * 66 + index * 4) / 12) % idle.getClip().duration;
		run.time = ((Math.floor((distance / 3.4 + phase) * 8) % 8) / 8) * run.getClip().duration;
		mixer.update(0);
		player.stanceAmount = pose === "stance" ? amount : 0;
		const crouch = pose === "stance" ? amount : pose === "block" ? 0.55 : 0;
		const lean = running * moving * 0.22;
		bones.Torso.rotateX(crouch * 0.58 + lean);
		bones.Head.rotateX(-lean * 0.65 - crouch * 0.28);
		if (pose === "block") {
			bones.Torso.rotateY(Math.sin(Math.floor(time * 44) * 0.8 + index) * 0.24);
		}
		if (pose === "wrap") {
			bones.Torso.rotateX(0.42 * (1 - fallen));
			bones.UpperLegR.rotateX(-0.55 * fallen);
			bones.LowerLegL.rotateX(0.85 * fallen);
		}
		if (pose === "tackle") {
			bones.Torso.rotateZ(0.36 * fallen);
		}
		bones.Body.position.y -= crouch * 0.003;
		for (const side of ["L", "R"]) {
			bones[`UpperLeg${side}`].rotateX(-crouch * 0.32);
			bones[`LowerLeg${side}`].rotateX(crouch * 0.55);
		}
		if (
			pose === "wrap" ||
			pose === "tackle" ||
			pose === "block" ||
			pose === "catch" ||
			pose === "carry"
		) {
			for (const side of ["L", "R"]) {
				if (pose === "carry" && side === "L") {
					continue;
				}
				bones[`UpperArm${side}`].rotateX(
					pose === "wrap" ? -1.32 : pose === "carry" || pose === "tackle" ? -0.48 : -0.95,
				);
				bones[`LowerArm${side}`].rotateZ((side === "L" ? -1 : 1) * 0.6);
			}
		}
		if (pose === "throw") {
			bones.UpperArmR.rotateX(-1.6 * amount);
			bones.Torso.rotateY(-0.3 * amount);
		}
		player.fallAmount = fallen;
		const impact = pose === "wrap" || pose === "tackle" ? Math.sin(fallen * Math.PI) : 0;
		bones.LowerLegR.rotateX(impact * 1.15);
		model.rotation.z = impact * (pose === "wrap" ? -0.58 : 0.43);
		const angle = fallen * Math.PI * 0.48 + impact * 0.44;
		model.rotation.x = angle;
		// Rotate around the hips, then place the actual skinned body on the turf.
		model.position.set(0, 1.05 * (1 - Math.cos(angle)) - fallen * 0.7, -1.05 * Math.sin(angle));
		if (pose === "wrap" || pose === "tackle" || pose === "recover") {
			// Refresh the skinned mesh bind inverse before measuring. updateWorldMatrix
			// skips SkinnedMesh.updateMatrixWorld and would measure the previous pose's transform.
			player.updateWorldMatrix(true, false);
			model.updateMatrixWorld(true);
			groundBounds.setFromObject(model, true);
			model.position.y += 0.055 + impact * 0.28 - groundBounds.min.y;
			model.updateMatrixWorld(true);
		}
	};
	return player;
}
