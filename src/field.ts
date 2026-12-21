import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { createFieldMarkings, createPlayer } from "./field-models";
import { smooth } from "./math";
import { simulatePlay } from "./simulation";
import type { Play, Team } from "./types";

type Transition = {
	started: number;
	players: { position: THREE.Vector3; visible: boolean }[];
	ball: THREE.Vector3;
	ballVisible: boolean;
	marker: THREE.Vector3;
	markerVisible: boolean;
};

export function createField(canvas: HTMLCanvasElement, away: Team, home: Team) {
	let transition: Transition | null = null;
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.setClearColor(0x111d17);
	const scene = new THREE.Scene();
	scene.fog = new THREE.Fog(0x15251c, 130, 240);
	const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
	camera.position.set(28, 42, 55);
	const controls = new OrbitControls(camera, canvas);
	controls.target.set(50, 0, 0);
	controls.enableDamping = true;
	controls.dampingFactor = 0.08;
	controls.minDistance = 15;
	controls.maxDistance = 150;
	controls.maxPolarAngle = Math.PI / 2 - 0.05;
	controls.update();
	controls.saveState();
	scene.add(new THREE.HemisphereLight(0xe8f6e5, 0x344d31, 2));
	const sun = new THREE.DirectionalLight(0xffffff, 1.3);
	sun.position.set(-20, 60, 30);
	scene.add(sun);

	const { group, lineOfScrimmage, gainLine } = createFieldMarkings(away, home);
	scene.add(group);
	const playerGroups = Array.from({ length: 22 }, (_, index) =>
		createPlayer(index < 11 ? `#${away.color || "ed6b26"}` : `#${home.color || "169cda"}`),
	);
	scene.add(...playerGroups);
	const ball = new THREE.Mesh(
		new THREE.SphereGeometry(0.27, 10, 8),
		new THREE.MeshStandardMaterial({ color: 0x7f3d19 }),
	);
	ball.scale.set(1.4, 0.8, 0.8);
	scene.add(ball);
	const marker = new THREE.Mesh(
		new THREE.RingGeometry(0.75, 1.02, 24),
		new THREE.MeshBasicMaterial({ color: 0xc9f476, side: THREE.DoubleSide }),
	);
	marker.rotation.x = -Math.PI / 2;
	marker.position.y = 0.1;
	scene.add(marker);

	const models = { playerGroups, ball, marker, lineOfScrimmage, gainLine };
	function resize() {
		const w = canvas.clientWidth,
			h = canvas.clientHeight;
		if (!w || !h) return;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	}

	function update(play: Play, progress: number) {
		simulatePlay(play, progress, models, away);
		const previousFrame = transition;
		if (previousFrame) {
			const blend = smooth((performance.now() - previousFrame.started) / 1100);
			playerGroups.forEach((player, i) => {
				const previous = previousFrame.players[i];
				player.position.lerpVectors(previous.position, player.position, blend);
				player.visible = blend < 0.5 ? previous.visible || player.visible : player.visible;
			});
			ball.position.lerpVectors(previousFrame.ball, ball.position, blend);
			marker.position.lerpVectors(previousFrame.marker, marker.position, blend);
			if (blend < 0.5) {
				ball.visible = previousFrame.ballVisible || ball.visible;
				marker.visible = previousFrame.markerVisible || marker.visible;
			}
			if (blend >= 1) transition = null;
		}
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
				})),
				ball: ball.position.clone(),
				ballVisible: ball.visible,
				marker: marker.position.clone(),
				markerVisible: marker.visible,
			};
		}
	}

	resize();
	window.addEventListener("resize", resize);
	return {
		update,
		beginTransition,
		isTransitioning: () => transition !== null,
		reset: () => controls.reset(),
	};
}
