class RocketSimRenderer {
    constructor(container) {
        this.container = container;
        this.config = new Config();
        this.spectateIdx = -1;
        this.spectateCount = 0;
        this.carCamTime = 0;

        // Scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000000);

        // Camera
        this.camera = new THREE.PerspectiveCamera(
            75,
            window.innerWidth / window.innerHeight,
            0.1,
            50000
        );

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.container.appendChild(this.renderer.domElement);

        // Lighting
        const ambientLight = new THREE.AmbientLight(0x404040, 2);
        this.scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 1);
        dirLight.position.set(-0.3, 0.2, -1).normalize();
        this.scene.add(dirLight);

        // Models
        this.carModel = null;
        this.ballMesh = null;
        this.carMeshes = [];
        this.carRibbons = [];
        this.carRibbonMeshes = [];
        this.blueCarTexture = null;
        this.orangeCarTexture = null;
        this.smallInactive = null;
        this.smallActive = null;
        this.bigInactive = null;
        this.bigActive = null;
        this.boostPadTexture = null;
        this.boostPadGroups = [];
        this.loadAssets();

        window.addEventListener('resize', () => this.onWindowResize());
        this.renderer.domElement.addEventListener('click', () => this.onMouseClick());
    }

    loadAssets() {
        const objLoader = new THREE.OBJLoader();
        const textureLoader = new THREE.TextureLoader();

        // Preload car textures
        this.blueCarTexture = textureLoader.load('/data/T_Octane_B.png', () => console.log('Blue car texture loaded'), undefined, (err) => console.error('Blue car texture load error:', err));
        this.orangeCarTexture = textureLoader.load('/data/T_Octane_O.png', () => console.log('Orange car texture loaded'), undefined, (err) => console.error('Orange car texture load error:', err));

        // Load ball
        objLoader.load('/data/Ball.obj', (object) => {
            console.log('Ball model loaded successfully');
            object.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    child.material = new THREE.MeshStandardMaterial({
                        map: textureLoader.load('/data/T_Ball.png', () => console.log('Ball texture loaded'), undefined, (err) => console.error('Ball texture load error:', err)),
                        roughness: 0.5,
                        metalness: 0.3
                    });
                }
            });
            this.ballMesh = object;
            this.scene.add(this.ballMesh);
            // Set initial ball position
            this.ballMesh.position.set(0, 0, 0);
        }, (xhr) => {
            console.log('Ball load progress: ' + (xhr.loaded / xhr.total * 100) + '% loaded');
        }, (err) => console.error('Ball model load error:', err));

        // Load car model
        objLoader.load('/data/Octane.obj', (object) => {
            console.log('Car model loaded successfully');
            this.carModel = object;
        }, (xhr) => {
            console.log('Car load progress: ' + (xhr.loaded / xhr.total * 100) + '% loaded');
        }, (err) => console.error('Car model load error:', err));

        // Load boost glow texture
        this.boostGlowTexture = textureLoader.load('/data/T_Boost_Glow.png', () => console.log('Boost glow texture loaded'), undefined, (err) => console.error('Boost glow texture load error:', err));

        // Load boost pad texture
        this.boostPadTexture = textureLoader.load('/data/T_BoostPad.png', () => console.log('Boost pad texture loaded'), undefined, (err) => console.error('Boost pad texture load error:', err));

        // Load boost pad models
        const loadBoostModel = (name, prop) => {
            objLoader.load(`/data/${name}.obj`, (object) => {
                console.log(`${name} model loaded successfully`);
                object.traverse((child) => {
                    if (child instanceof THREE.Mesh) {
                        child.material = new THREE.MeshStandardMaterial({
                            map: this.boostPadTexture,
                            roughness: 0.2,
                            metalness: 0.4
                        });
                    }
                });
                this[prop] = object;
            }, (xhr) => {
                console.log(`${name} load progress: ` + (xhr.loaded / xhr.total * 100) + '% loaded');
            }, (err) => console.error(`${name} model load error:`, err));
        };

        loadBoostModel('BoostPad_Small_0', 'smallInactive');
        loadBoostModel('BoostPad_Small_1', 'smallActive');
        loadBoostModel('BoostPad_Big_0', 'bigInactive');
        loadBoostModel('BoostPad_Big_1', 'bigActive');

        // Load arena mesh with custom shader
        objLoader.load('/data/ArenaMeshCustom.obj', (object) => {
            console.log('Arena model loaded successfully');
            object.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    child.material = new THREE.ShaderMaterial({
                        uniforms: {
                            ballPos: { value: new THREE.Vector3(0, 0, 0) },
                            cameraPos: { value: this.camera.position }
                        },
                        vertexShader: `
                            varying vec3 vPosition;
                            varying vec3 vNormal;
                            void main() {
                                vPosition = position;
                                vNormal = normal;
                                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                            }
                        `,
                        fragmentShader: `
                            uniform vec3 ballPos;
                            uniform vec3 cameraPos;
                            varying vec3 vPosition;
                            varying vec3 vNormal;

                            void main() {
                                float gameY = vPosition.y;
                                float minRatio = 0.1;
                                float ratio = clamp((gameY + 0.0001) / 6000.0, -1.0, 1.0);
                                if (abs(ratio) < minRatio) {
                                    ratio = minRatio * sign(ratio);
                                }

                                float colRatio = 0.2 + sqrt(abs(ratio)) * 0.8;
                                colRatio *= 0.75;

                                vec3 arenaCol = vec3(0.0);
                                if (ratio > 0.0) {
                                    arenaCol.r = colRatio;
                                    arenaCol.g = colRatio * 0.65;
                                } else if (ratio < 0.0) {
                                    arenaCol.b = colRatio;
                                    arenaCol.g = colRatio * 0.675;
                                }

                                arenaCol.r = max(arenaCol.r, 0.35);
                                arenaCol.g = max(arenaCol.g, 0.35);
                                arenaCol.b = max(arenaCol.b, 0.35);

                                float len = length(arenaCol);
                                arenaCol = normalize(arenaCol) * max(len, 0.6);

                                bool isFloor = vNormal.x > 0.95;
                                bool isCeil = vNormal.x < -0.95;
                                float backlight = abs(abs(vNormal.z) * 0.7 + abs(vNormal.x) * 0.3) * 0.6 + 0.4;
                                float lightRatio = min(backlight * 0.4 + max(0.0, vNormal.y) * 0.2, 1.0);

                                vec3 color = arenaCol * lightRatio;

                                float ballRadius = 100.0;
                                float circleWidth = 10.0;
                                float minFloorNormZ = 0.95;
                                float minFadeHeight = 250.0;
                                float maxFadeHeight = 1000.0;
                                if (vNormal.z > minFloorNormZ) {
                                    if (ballPos.y > 250.0) {
                                        float heightRatio = clamp((ballPos.y - minFadeHeight) / (maxFadeHeight - minFadeHeight), 0.0, 1.0);
                                        vec2 deltaToBall2D = vec2(-vPosition.x, vPosition.y) - vec2(-ballPos.x, -ballPos.z);
                                        float distToBall2D = length(deltaToBall2D);
                                        float secondCircleSize = ballRadius + 100.0;

                                        bool inFirstCircle = distToBall2D < ballRadius && distToBall2D > (ballRadius - circleWidth);
                                        bool inSecondCircle = distToBall2D < secondCircleSize && distToBall2D > (secondCircleSize - circleWidth);

                                        if (inFirstCircle) {
                                            color = mix(color, vec3(1.0), 0.5 * heightRatio);
                                        }
                                        if (inSecondCircle) {
                                            color = mix(color, vec3(1.0), 0.25 * heightRatio);
                                        }
                                    }
                                }

                                gl_FragColor = vec4(color, 1.0);
                            }
                        `,
                        side: THREE.FrontSide
                    });
                }
            });

            // Apply rotation to match coord system (game Z up -> Three Y up, game Y -> -Three Z)
            object.rotation.x = -Math.PI / 2;

            this.scene.add(object);
            this.arenaMesh = object;

            // Add wireframe
            object.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    const wireframeGeometry = new THREE.WireframeGeometry(child.geometry);
                    const wireframeMaterial = new THREE.ShaderMaterial({
                        uniforms: {
                            cameraPos: { value: this.camera.position }
                        },
                        vertexShader: `
                            varying vec3 vNormal;
                            varying vec3 vPosition;
                            void main() {
                                vNormal = normalize(normalMatrix * normal);
                                vPosition = (modelMatrix * vec4(position, 1.0)).xyz;
                                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                            }
                        `,
                        fragmentShader: `
                            uniform vec3 cameraPos;
                            varying vec3 vNormal;
                            varying vec3 vPosition;
                            void main() {
                                bool isFloor = vNormal.y > 0.95;
                                bool isCeil = vNormal.y < -0.95;
                                float edgeRatio = (isFloor || isCeil) ? 0.7 : 1.0;

                                vec3 viewDir = normalize(cameraPos - vPosition);
                                float fresnel = clamp(1.0 - dot(vNormal, viewDir), 0.0, 1.0);
                                float alpha = fresnel * 0.5 + 0.45;

                                vec3 color = vec3(edgeRatio * 0.05);
                                gl_FragColor = vec4(color, alpha);
                            }
                        `,
                        transparent: true,
                        blending: THREE.AdditiveBlending,
                        depthTest: true,
                        depthWrite: false,
                        side: THREE.FrontSide
                    });
                    const wireframe = new THREE.LineSegments(wireframeGeometry, wireframeMaterial);
                    child.add(wireframe);
                }
            });
        }, (xhr) => {
            console.log('Arena load progress: ' + (xhr.loaded / xhr.total * 100) + '% loaded');
        }, (err) => console.error('Arena model load error:', err));
    }

    createCarMesh(teamNum) {
        let carObj;

        if (this.carModel) {
            carObj = this.carModel.clone();
            carObj.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    child.material = new THREE.MeshStandardMaterial({
                        map: teamNum === 0 ? this.blueCarTexture : this.orangeCarTexture,
                        roughness: 0.6,
                        metalness: 0.4
                    });
                }
            });
        } else {
            // Fallback
            const carGeometry = new THREE.BoxGeometry(118, 84, 36);
            const carMaterial = new THREE.MeshStandardMaterial({
                color: teamNum === 0 ? 0x4488ff : 0xff8844,
                roughness: 0.6,
                metalness: 0.4
            });
            carObj = new THREE.Mesh(carGeometry, carMaterial);
        }

        carObj.userData = { teamNum: teamNum };
        carObj.visible = false;
        this.scene.add(carObj);

        // Create ribbon
        const ribbonEmitter = new RibbonEmitter();
        const maxPoints = 100;
        const positions = new Float32Array(maxPoints * 2 * 3);
        const uvs = new Float32Array(maxPoints * 2 * 2);
        const alphas = new Float32Array(maxPoints * 2);
        const indices = new Uint32Array((maxPoints - 1) * 6);

        const ribbonGeometry = new THREE.BufferGeometry();
        ribbonGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        ribbonGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        ribbonGeometry.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
        ribbonGeometry.setIndex(new THREE.BufferAttribute(indices, 1));

        const ribbonMaterial = new THREE.ShaderMaterial({
            uniforms: {
                boostTexture: { value: this.boostGlowTexture },
                baseColor: { value: new THREE.Color(1, 0.9, 0.4) }
            },
            vertexShader: `
                attribute float alpha;
                varying vec2 vUv;
                varying float vAlpha;
                void main() {
                    vUv = uv;
                    vAlpha = alpha;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform sampler2D boostTexture;
                uniform vec3 baseColor;
                varying vec2 vUv;
                varying float vAlpha;
                void main() {
                    vec4 texColor = texture2D(boostTexture, vUv);
                    gl_FragColor = vec4(baseColor * texColor.rgb, texColor.a * vAlpha);
                    gl_FragColor.rgb *= gl_FragColor.a;
                }
            `,
            transparent: true,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthTest: true,
            depthWrite: false
        });

        const ribbonMesh = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
        ribbonMesh.visible = false;
        this.scene.add(ribbonMesh);

        this.carRibbons.push(ribbonEmitter);
        this.carRibbonMeshes.push(ribbonMesh);

        return carObj;
    }

    updateCarTeam(i, teamNum) {
        const mesh = this.carMeshes[i];
        if (mesh.userData.teamNum === teamNum) return;

        mesh.userData.teamNum = teamNum;

        if (this.carModel) {
            mesh.traverse((child) => {
                if (child instanceof THREE.Mesh) {
                    child.material.map = teamNum === 0 ? this.blueCarTexture : this.orangeCarTexture;
                    child.material.needsUpdate = true;
                }
            });
        } else {
            mesh.material.color.set(teamNum === 0 ? 0x4488ff : 0xff8844);
            mesh.material.needsUpdate = true;
        }
    }

    updateRibbonGeometry(ribbon, ribbonMesh, lifetime, width, startTaperTime, deltaTime) {
        const points = ribbon.points;
        if (points.length < 2) {
            ribbonMesh.visible = false;
            return;
        }

        const positions = [];
        const uvs = [];
        const alphas = [];
        const indices = [];
        let totalLength = 0;
        const lengths = [0];
        let vertexIndex = 0;

        // Calculate segment lengths for UVs
        for (let i = 0; i < points.length - 1; i++) {
            const delta = points[i + 1].pos.sub(points[i].pos);
            totalLength += delta.length();
            lengths.push(totalLength);
        }

        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];

            if (!p1.connected) continue;

            const alpha = Math.max(0, 1 - (p1.timeActive / lifetime));
            if (alpha <= 0) continue;

            const delta = p2.pos.sub(p1.pos);
            const segmentLength = delta.length();
            if (segmentLength < 1e-8) continue;

            let taper = 1;
            if (p1.timeActive < startTaperTime) {
                taper = p1.timeActive / startTaperTime;
            }
            taper *= width;

            const perp = delta.cross(new Vector3(0, 0, 1)).normalize();
            const halfWidth = perp.scale(taper / 2);

            const u = lengths[i] / (totalLength || 1);

            positions.push(...p1.pos.sub(halfWidth).toThree().toArray());
            positions.push(...p1.pos.add(halfWidth).toThree().toArray());
            uvs.push(u, 0);
            uvs.push(u, 1);
            alphas.push(alpha);
            alphas.push(alpha);

            if (i < points.length - 2 && points[i + 1].connected) {
                indices.push(vertexIndex, vertexIndex + 1, vertexIndex + 2);
                indices.push(vertexIndex + 1, vertexIndex + 3, vertexIndex + 2);
            }
            vertexIndex += 2;
        }

        if (positions.length < 6 || indices.length < 3) {
            ribbonMesh.visible = false;
            return;
        }

        ribbonMesh.visible = true;
        const geometry = ribbonMesh.geometry;
        geometry.getAttribute('position').array.set(positions);
        geometry.getAttribute('position').needsUpdate = true;
        geometry.getAttribute('uv').array.set(uvs);
        geometry.getAttribute('uv').needsUpdate = true;
        geometry.getAttribute('alpha').array.set(alphas);
        geometry.getAttribute('alpha').needsUpdate = true;
        geometry.setIndex(indices);
        geometry.getIndex().needsUpdate = true;
        geometry.setDrawRange(0, indices.length);
    }

    calcCameraState(state, interpRatio, deltaTime, isConnected) {
        const ballPos = state.ballState.getPos(interpRatio);
        let cameraPos = new Vector3(-4000, 0, 1000);
        let targetPos = ballPos;
        let fov = this.config.cameraBirdFov;

        if (isConnected) {
            const isSpectatingCar = this.spectateIdx > -1 && 
                                    this.spectateIdx < state.carStates.length;

            if (isSpectatingCar) {
                const carState = state.carStates[this.spectateIdx];
                const carPos = carState.phys.getPos(interpRatio);
                const carVel = carState.phys.getVel(interpRatio);
                const carForward = carState.phys.getForward(interpRatio);

                // Calculate ball cam
                let height = this.config.cameraHeight;
                let dist = this.config.cameraDistance;

                const delta = ballPos.sub(carPos);
                const leanScale = delta.safeNormalize().z;

                if (leanScale > 0) {
                    const heightClamp = Math.abs(ballPos.z - carPos.z) / this.config.cameraLeanMinHeightClamp;
                    height *= 1 - Math.min(leanScale * this.config.cameraLeanHeightScale, heightClamp);
                    dist *= 1 - leanScale * this.config.cameraLeanDistScale;
                }

                const horizontalDir = delta.safeNormalize().mul(new Vector3(1, 1, 0)).safeNormalize();
                let ballCamOffset = horizontalDir.scale(-dist);
                ballCamOffset.z += height;
                ballCamOffset = ballCamOffset.safeNormalize().scale(dist);

                const ballCamPos = carPos.add(ballCamOffset);
                const ballCamDir = ballPos.sub(ballCamPos).safeNormalize();

                // Calculate car cam dir
                let carCamDir;
                if (carVel.length() > 0) {
                    carCamDir = carVel.mul(new Vector3(1, 1, 0)).safeNormalize();
                } else {
                    carCamDir = carForward.mul(new Vector3(1, 1, 0));
                    if (carCamDir.length() > 0) {
                        carCamDir = carCamDir.safeNormalize();
                    } else {
                        carCamDir = new Vector3(1, 0, 0);
                    }
                }

                let carCamOffset = carCamDir.scale(-dist);
                carCamOffset.z = height;
                const carCamPos = carPos.add(carCamOffset);
                const carCamDirFinal = carCamDir;

                // Determine if dribbling
                const carBallDelta = ballPos.sub(carPos);
                let dribbling = false;
                if (carVel.length() > 500) {
                    if (90 < carBallDelta.z && carBallDelta.z < 200) {
                        if (carBallDelta.mul(new Vector3(1, 1, 0)).length() < 135) {
                            if (ballPos.z < 300) {
                                dribbling = true;
                            }
                        }
                    }
                }

                // Update car cam time
                const carCamStartDelay = 0.25;
                const carCamMaxTime = 0.65;
                const carCamIncSpeed = 0.8;
                let carCamDecSpeed = 0.5;
                if (carBallDelta.length() > 1000) {
                    carCamDecSpeed *= 2;
                }

                if (dribbling) {
                    this.carCamTime += carCamIncSpeed * deltaTime;
                } else {
                    this.carCamTime = Math.min(this.carCamTime, carCamMaxTime);
                    this.carCamTime = Math.max(0, this.carCamTime - carCamDecSpeed * deltaTime);
                }

                const carCamRatio = Math.min(Math.max((this.carCamTime - carCamStartDelay) / (carCamMaxTime - carCamStartDelay), 0), 1);
                cameraPos = ballCamPos.scale(1 - carCamRatio).add(carCamPos.scale(carCamRatio));
                const camDir = ballCamDir.scale(1 - carCamRatio).add(carCamDirFinal.scale(carCamRatio)).safeNormalize();
                targetPos = cameraPos.add(camDir);

                fov = this.config.cameraFov;
            } else {
                this.carCamTime = 0;
            }
        }

        return { cameraPos, targetPos, fov };
    }

    render(state, interpRatio, deltaTime, isConnected) {
        const curTime = Date.now() / 1000;

        // Update ball
        if (this.ballMesh) {
            const ballPos = state.ballState.getPos(interpRatio);
            const ballForward = state.ballState.getForward(interpRatio);
            const ballUp = state.ballState.getUp(interpRatio);

            this.ballMesh.position.copy(ballPos.toThree());
            this.setObjectOrientation(this.ballMesh, ballForward, ballUp);

            // Update arena and wireframe uniforms
            if (this.arenaMesh) {
                this.arenaMesh.traverse((child) => {
                    if (child instanceof THREE.Mesh && child.material.uniforms) {
                        child.material.uniforms.ballPos.value.copy(ballPos.toThree());
                        child.material.uniforms.cameraPos.value.copy(this.camera.position);
                    }
                    if (child instanceof THREE.LineSegments && child.material.uniforms) {
                        child.material.uniforms.cameraPos.value.copy(this.camera.position);
                    }
                });
            }
        }

        // Update cars and ribbons only if connected
        if (isConnected) {
            // Handle car count changes by recreating meshes if necessary
            if (this.carMeshes.length !== state.carStates.length) {
                // Remove all existing car and ribbon meshes
                this.carMeshes.forEach(mesh => this.scene.remove(mesh));
                this.carRibbonMeshes.forEach(mesh => this.scene.remove(mesh));

                // Clear arrays
                this.carMeshes = [];
                this.carRibbons = [];
                this.carRibbonMeshes = [];

                // Create new meshes for current cars
                state.carStates.forEach(carState => {
                    const carMesh = this.createCarMesh(carState.teamNum);
                    this.carMeshes.push(carMesh);
                });
            }

            for (let i = 0; i < state.carStates.length; i++) {
                const carState = state.carStates[i];
                const carMesh = this.carMeshes[i];
                const carRibbon = this.carRibbons[i];
                const carRibbonMesh = this.carRibbonMeshes[i];

                // Update team color if changed
                this.updateCarTeam(i, carState.teamNum);

                if (carState.isDemoed) {
                    carMesh.visible = false;
                    carRibbonMesh.visible = false;
                    carRibbon.clear();
                    continue;
                }

                carMesh.visible = true;
                const carPos = carState.phys.getPos(interpRatio);
                const carForward = carState.phys.getForward(interpRatio);
                const carUp = carState.phys.getUp(interpRatio);

                carMesh.position.copy(carPos.toThree());
                this.setObjectOrientation(carMesh, carForward, carUp);

                // Update and render boost ribbon
                const RIBBON_LIFETIME = 0.3;
                const RIBBON_WIDTH = 30;
                const START_TAPER_TIME = RIBBON_LIFETIME / 10;
                const EMIT_DELAY = 0.005;
                const emitPos = carPos.sub(carForward.scale(40)).add(carUp.scale(10));
                const emitVel = carForward.scale(-100);

                carRibbon.update(
                    carState.isBoosting,
                    EMIT_DELAY,
                    emitPos,
                    emitVel,
                    RIBBON_LIFETIME,
                    deltaTime
                );

                if (carState.phys.isTeleporting()) {
                    carRibbon.clear();
                }

                this.updateRibbonGeometry(
                    carRibbon,
                    carRibbonMesh,
                    RIBBON_LIFETIME,
                    RIBBON_WIDTH,
                    START_TAPER_TIME,
                    deltaTime
                );
            }

            this.spectateCount = state.carStates.length;

            // Render boost pads if available
            if (state.boostPadStates && this.smallInactive && this.smallActive && this.bigInactive && this.bigActive) {
                if (this.boostPadGroups.length !== state.boostPadLocations.length) {
                    // Remove old groups
                    this.boostPadGroups.forEach(g => this.scene.remove(g.group));
                    this.boostPadGroups = [];

                    for (let i = 0; i < state.boostPadLocations.length; i++) {
                        const loc = state.boostPadLocations[i];
                        const isBig = loc.z === 73;
                        const inactiveObj = (isBig ? this.bigInactive : this.smallInactive).clone();
                        const activeObj = (isBig ? this.bigActive : this.smallActive).clone();

                        const group = new THREE.Group();
                        group.add(inactiveObj);
                        group.add(activeObj);
                        const threePos = loc.toThree();
                        threePos.y -= 70;
                        group.position.copy(threePos);
                        group.rotation.x = -Math.PI / 2;
                        group.scale.set(2, 2, 2);

                        this.scene.add(group);
                        this.boostPadGroups.push({ group, inactiveObj, activeObj, isBig });
                    }
                }

                // Update visibility based on states
                for (let i = 0; i < state.boostPadStates.length; i++) {
                    const active = state.boostPadStates[i];
                    const { inactiveObj, activeObj } = this.boostPadGroups[i];
                    inactiveObj.visible = !active;
                    activeObj.visible = !!active;
                }
            }
        }

        // Update camera
        const { cameraPos, targetPos, fov } = this.calcCameraState(state, interpRatio, deltaTime, isConnected);
        this.camera.position.copy(cameraPos.toThree());
        this.camera.lookAt(targetPos.toThree());
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();

        this.renderer.render(this.scene, this.camera);
    }

    setObjectOrientation(mesh, forward, up) {
        const fwd = forward.toThree();
        const upVec = up.toThree();
        const right = new THREE.Vector3().crossVectors(upVec, fwd);

        const matrix = new THREE.Matrix4();
        matrix.makeBasis(fwd, right, upVec);
        mesh.setRotationFromMatrix(matrix);
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    onMouseClick() {
        if (this.spectateCount === 0) return;
        this.spectateIdx++;
        if (this.spectateIdx >= this.spectateCount) {
            this.spectateIdx = -1;
        }
    }

    findClosestCarToBall(state) {
        let closestIdx = -1;
        let closestDist = 100000;
        const ballPos = state.ballState.nextPos;

        for (let i = 0; i < state.carStates.length; i++) {
            const carPos = state.carStates[i].phys.nextPos;
            const dist = carPos.sub(ballPos).length();
            if (dist < closestDist) {
                closestIdx = i;
                closestDist = dist;
            }
        }
        return closestIdx;
    }
}