import * as THREE from 'three';

// Scratch for the audio-occlusion ray walk (render/SpatialAudioController.jsx), so its hot loop allocates nothing.
export const _audioDir = new THREE.Vector3();
export const _rayStart = new THREE.Vector3();
