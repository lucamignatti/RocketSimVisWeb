class SocketListener {
    constructor(onStateUpdate) {
        this.onStateUpdate = onStateUpdate;
        this.ws = null;
        this.connected = false;
        this.lastRecvTime = 0;
        this.timeoutId = null;
        this.dataTimeout = 5; // seconds
    }

    connect(port = 9274) {
        // pulsar patch: derive the websocket endpoint from how the page was loaded, so the
        // visualizer works both locally (http://localhost:9275 -> ws://localhost:9274) and
        // remotely through tailscale serve (https://<host>:8443 -> wss://<host>:10000).
        let url;
        if (location.protocol === 'https:') {
            url = `wss://${location.hostname}:10000`;
        } else {
            url = `ws://${location.hostname || 'localhost'}:${port}`;
        }
        this.ws = new WebSocket(url);
        this.ws.onopen = () => {
            console.log(`WebSocket opened to ${url}`);
            // Do not set connected to true here
        };
        this.ws.onmessage = (event) => {
            try {
                const j = JSON.parse(event.data);
                const now = Date.now() / 1000;
                const interval = now - this.lastRecvTime;
                this.lastRecvTime = now;
                // Set connected to true when data is received
                this.connected = true;
                // Reset the timeout on data receipt
                this.resetTimeout();
                this.onStateUpdate(j, now, interval);
            } catch (err) {
                console.error("Error parsing message:", err);
                this.connected = false;
                this.resetTimeout();
            }
        };
        this.ws.onclose = () => {
            console.log("WebSocket closed. Attempting to reconnect...");
            this.connected = false;
            clearTimeout(this.timeoutId);
            setTimeout(() => this.connect(port), 1000);
        };
        this.ws.onerror = (err) => {
            console.error("WebSocket error:", err);
            this.connected = false;
            clearTimeout(this.timeoutId);
            setTimeout(() => this.connect(port), 1000);
        };
    }

    resetTimeout() {
        if (this.timeoutId) {
            clearTimeout(this.timeoutId);
        }
        this.timeoutId = setTimeout(() => {
            this.connected = false;
        }, this.dataTimeout * 1000);
    }
}