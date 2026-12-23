import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { createFieldMarkings } from "./field-models";
import { smooth } from "./math";
import { createPlayer, loadPlayers } from "./players";
import { createResetPath, sampleResetPath } from "./reset";
import { playSituation, simulatePlay } from "./simulation";
import { createStadium } from "./stadium";
import type { Play, Team } from "./types";

type Transition = {
	started: number;
	players: { position: THREE.Vector3; visible: boolean; facing: number; fallen: number }[];
	paths?: { path: ReturnType<typeof createResetPath>; visible: boolean; stance: number }[];
};

export async function createField(canvas: HTMLCanvasElement, away: Team, home: Team) {
	let transition: Transition | null = null;
	const asset = await loadPlayers();
	const reduced = matchMedia("(prefers-reduced-motion: reduce)");
	let manualCamera = false;
	let cameraReady = false;
	let wide = false;
	let lastCameraTime = performance.now();
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.setClearColor(0x9dafb4);
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.03;
	const scene = new THREE.Scene();
	scene.fog = new THREE.Fog(0x9dafb4, 100, 250);
	const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);
	camera.position.set(28, 42, 55);
	const controls = new OrbitControls(camera, canvas);
	controls.target.set(50, 0, 0);
	controls.enableDamping = true;
	controls.dampingFactor = 0.08;
	controls.minDistance = 7;
	controls.maxDistance = 150;
	controls.maxPolarAngle = Math.PI / 2 - 0.05;
	controls.update();
	controls.saveState();
	controls.addEventListener("start", () => {
		manualCamera = true;
	});
	scene.add(new THREE.HemisphereLight(0xd9e8ff, 0x59603a, 1.5));
	const sun = new THREE.DirectionalLight(0xffe7bd, 2.8);
	sun.position.set(12, 44, -30);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	Object.assign(sun.shadow.camera, {
		left: -38,
		right: 38,
		top: 38,
		bottom: -38,
		near: 1,
		far: 140,
	});
	sun.shadow.bias = -0.0003;
	sun.shadow.normalBias = 0.025;
	sun.shadow.radius = 2;
	scene.add(sun.target);
	const fill = new THREE.DirectionalLight(0xc6dcff, 0.5);
	fill.position.set(60, 20, 40);
	scene.add(fill, createStadium());
	scene.add(sun);

	const { group, lineOfScrimmage, gainLine } = createFieldMarkings(away, home);
	scene.add(group);
	const playerGroups = Array.from({ length: 22 }, (_, index) =>
		createPlayer(
			asset,
			index < 11 ? `#${away.color || "ed6b26"}` : `#${home.color || "169cda"}`,
			index % 11,
			index >= 11,
		),
	);
	scene.add(...playerGroups);
	const ball = new THREE.Mesh(
		new THREE.SphereGeometry(0.16, 12, 8),
		new THREE.MeshStandardMaterial({ color: 0x7f3d19 }),
	);
	ball.scale.set(1.7, 1, 1);
	ball.castShadow = true;
	for (let i = 0; i < 4; i++) {
		const lace = new THREE.Mesh(
			new THREE.BoxGeometry(0.022, 0.015, 0.09),
			new THREE.MeshStandardMaterial({ color: 0xf3dfba }),
		);
		lace.position.set((i - 1.5) * 0.04, 0.156, 0);
		ball.add(lace);
	}
	scene.add(ball);
	const marker = new THREE.Mesh(
		new THREE.RingGeometry(0.68, 0.76, 40),
		new THREE.MeshBasicMaterial({ color: 0xf2b544, side: THREE.DoubleSide }),
	);
	marker.rotation.x = -Math.PI / 2;
	marker.position.y = 0.1;
	scene.add(marker);

	const contacts = playerGroups.map(() => {
		const shadow = new THREE.Mesh(
			new THREE.CircleGeometry(0.48, 16),
			new THREE.MeshBasicMaterial({
				color: 0x152213,
				transparent: true,
				opacity: 0.23,
				depthWrite: false,
			}),
		);
		shadow.rotation.x = -Math.PI / 2;
		shadow.scale.y = 0.7;
		scene.add(shadow);
		return shadow;
	});
	const models = { playerGroups, ball, marker, lineOfScrimmage, gainLine };
	function resize() {
		const w = canvas.clientWidth,
			h = canvas.clientHeight;
		if (!w || !h) {
			return;
		}
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	}

	function update(play: Play, progress: number) {
		simulatePlay(play, progress, models, away);
		const previousFrame = transition;
		if (previousFrame) {
			previousFrame.paths ??= playerGroups.map((player, i) => ({
				path: createResetPath(
					previousFrame.players[i].position,
					player.position,
					previousFrame.players[i].facing,
					player.rotation.y,
					previousFrame.players[i].fallen,
					i,
				),
				visible: player.visible,
				stance: player.stanceAmount,
			}));
			const elapsed = (performance.now() - previousFrame.started) / 1000;
			let finished = true;
			playerGroups.forEach((player, i) => {
				const { path, visible, stance } = previousFrame.paths![i];
				const motion = sampleResetPath(path, elapsed);
				// Keep hidden players in place during breaks in play.
				if (!visible) {
					player.position.copy(path.from);
					player.visible = previousFrame.players[i].visible && elapsed < 0.4;
					if (elapsed < 0.4) {
						finished = false;
					}
					return;
				}
				player.position.copy(motion.position);
				player.rotation.y = motion.facing;
				player.visible = true;
				player.pose(
					elapsed / 5.5,
					motion.distance,
					motion.speed,
					motion.fallen > 0 ? "recover" : motion.settle > 0 ? "stance" : "run",
					motion.fallen > 0 ? motion.fallen : stance * motion.settle,
				);
				if (!motion.done) {
					finished = false;
				}
			});
			ball.visible = marker.visible = false;
			if (finished) {
				transition = null;
			}
		}
		const situation = playSituation(play);
		const now = performance.now();
		const cameraDelta = Math.min((now - lastCameraTime) / 1000, 0.1);
		lastCameraTime = now;
		if (!manualCamera) {
			// Establish the formation, then move in with the ball as the play develops.
			const follow = smooth((progress - 0.14) / 0.3);
			const finish = reduced.matches ? 0 : smooth((progress - 0.64) / 0.22);
			const focusX = THREE.MathUtils.lerp(situation.start - 1, ball.position.x + 1.5, follow);
			const target = wide
				? new THREE.Vector3(50, 0.5, 0)
				: new THREE.Vector3(
						THREE.MathUtils.clamp(focusX, -5, 105),
						0.9 + Math.min(2, Math.max(0, ball.position.y - 1.5) * 0.3) * follow,
						ball.position.z * follow,
					);
			const offset = wide
				? new THREE.Vector3(-5, 86, 66)
				: new THREE.Vector3(-8, 11, 16).lerp(new THREE.Vector3(-6, 8, 12), finish);
			if (!wide && situation.pass) {
				offset.multiplyScalar(
					1 + Math.sin(Math.PI * smooth((progress - 0.27) / 0.5)) * 0.42,
				);
			}
			if (!wide && situation.kick) {
				// Leave room for the kick's arc, then close in on the return.
				offset.lerpVectors(
					new THREE.Vector3(-10, 17, 24),
					new THREE.Vector3(-6, 9, 14),
					finish,
				);
			}
			if (!wide) {
				offset.multiplyScalar(Math.max(1, Math.sqrt(1.1 / camera.aspect)));
			}
			const amount = cameraReady ? 1 - Math.exp(-cameraDelta / 0.2) : 1;
			controls.target.lerp(target, amount);
			camera.position.lerp(target.clone().add(offset), amount);
			cameraReady = true;
		}
		sun.position.set(controls.target.x - 28, 44, -30);
		sun.target.position.set(controls.target.x, 0, 0);
		playerGroups.forEach((player, i) => {
			contacts[i].position.set(player.position.x, 0.06, player.position.z);
			contacts[i].visible = player.visible;
			contacts[i].scale.x = 1 + player.fallAmount * 1.2;
			contacts[i].rotation.z = player.rotation.y - Math.PI / 2;
		});
		controls.update();
		renderer.render(scene, camera);
	}
	function beginTransition() {
		if (playerGroups.length) {
			transition = {
				started: performance.now(),
				players: playerGroups.map((player) => ({
					position: player.position.clone(),
					visible: player.visible,
					facing: player.rotation.y,
					fallen: player.fallAmount,
				})),
			};
		}
	}

	resize();
	window.addEventListener("resize", resize);
	new ResizeObserver(resize).observe(canvas);
	return {
		update,
		beginTransition,
		isTransitioning: () => transition !== null,
		reset: () => {
			manualCamera = false;
			cameraReady = false;
		},
		setWide: (value: boolean) => {
			wide = value;
			manualCamera = false;
			cameraReady = false;
		},
	};
}
