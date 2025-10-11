class RocketSimViewer {
    constructor() {
        this.gameState = new GameState();
        this.renderer = new RocketSimRenderer(
            document.getElementById('canvas-container')
        );
        this.socketListener = new SocketListener(
            (data, recvTime, interval) => this.onStateReceived(data, recvTime, interval)
        );

        this.lastRenderTime = Date.now() / 1000;
        this.fpsCounter = 0;
        this.lastFps = 0;

        this.socketListener.connect(9274);
        this.animate();

        document.addEventListener('keydown', (e) => this.onKeyPress(e));
    }

    onStateReceived(jsonData, recvTime, interval) {
        this.gameState.readFromJson(jsonData, interval || 0.016);
        this.gameState.recvTime = recvTime;
        this.gameState.recvInterval = interval;
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        const curTime = Date.now() / 1000;
        const deltaTime = curTime - this.lastRenderTime;

        const interpInterval = Math.max(this.gameState.recvInterval || 0.016, 1e-6);
        const interpRatio = this.gameState.recvTime > 0 
            ? Math.min(Math.max((curTime - this.gameState.recvTime) / interpInterval, 0), 1)
            : 0;

        this.renderer.render(this.gameState, interpRatio, deltaTime, this.socketListener.connected);
        this.updateUI();

        this.fpsCounter++;
        if (Math.floor(curTime) > Math.floor(this.lastRenderTime)) {
            this.lastFps = this.fpsCounter;
            this.fpsCounter = 0;
        }

        this.lastRenderTime = curTime;
    }

    updateUI() {
        document.getElementById('fps').textContent = this.lastFps;
        document.getElementById('status').textContent = 
            this.socketListener.connected ? 'Connected' : 'Disconnected';
        document.getElementById('status').className = 
            this.socketListener.connected ? 'status-connected' : 'status-disconnected';

        const ballSpeed = this.gameState.ballState.nextVel.length() * (9 / 250);
        document.getElementById('ball-speed').textContent = ballSpeed.toFixed(2);
        document.getElementById('car-count').textContent = this.gameState.carStates.length;
    }

    onKeyPress(event) {
        if (event.key === 'p' || event.key === 'P') {
            this.renderer.spectateIdx = this.renderer.findClosestCarToBall(this.gameState);
        }
    }
}

const viewer = new RocketSimViewer();